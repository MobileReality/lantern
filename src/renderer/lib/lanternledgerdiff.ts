import type { PrFileDiff } from '../../main/lantern-prdiff';
import type { PrFile } from '../../main/lantern-prfile';
import { CODE_ROLE } from '../../shared/lantern-facts';
import type { LedgerAnchor, LedgerFact } from '../../shared/lantern-facts';
import { isLocalId } from '../../shared/local-review';
import { parseDiffRows } from './codeview';
import { symbolHit } from './lanternledgerspans';
import type { Span, SymbolHit } from './lanternledgerspans';

type RowKind = '+' | '-' | ' ';

interface LedgerRow {
  kind: RowKind;
  old: number | null;
  now: number | null;
  at: number;
  text: string;
}

interface LedgerSegment {
  file: string;
  fresh: boolean;
  rows: (LedgerRow | null)[];
}

interface FactDiff {
  segments: LedgerSegment[];
  notes: string[];
  total: number;
}

interface LedgerFileState {
  changed: boolean;
  rows: LedgerRow[];
  text: string | null;
  oldText: string | null;
  partial: boolean;
  cut: boolean;
  gone: boolean;
  clipped: boolean;
}

interface AnchorSpans {
  now: Span[];
  old: Span[];
}

interface LedgerSource {
  scope: 'PR' | 'comparison';
  file(path: string): Promise<LedgerFileState>;
}

interface LedgerReaders {
  readDiff(pr: string, path: string): Promise<PrFileDiff>;
  readFile(pr: string, path: string): Promise<PrFile>;
}

const DIFF_CONTEXT = 2;
const WHOLE_FILE: Span = [1, Number.POSITIVE_INFINITY];
const NO_HIT: SymbolHit = { spans: [], defined: false };
const KIND_OF = { add: '+', del: '-', ctx: ' ' } as const;

function rowsOfDiff(diff: string): LedgerRow[] {
  const rows: LedgerRow[] = [];
  let next = 1;
  for (const row of parseDiffRows(diff)) {
    if (row.type === 'hunk') {
      next = row.newStart ?? next;
      continue;
    }
    rows.push({ kind: KIND_OF[row.type], old: row.oldLn ?? null, now: row.newLn ?? null, at: row.newLn ?? next, text: row.code ?? '' });
    if (row.newLn !== undefined) next = row.newLn + 1;
  }
  return rows;
}

function isFreshFile(rows: readonly LedgerRow[]) {
  return rows.length > 0 && rows.every((r) => r.kind === '+');
}

function isGoneFile(rows: readonly LedgerRow[]) {
  return rows.length > 0 && rows.every((r) => r.kind === '-');
}

function newTextOf(rows: readonly LedgerRow[]) {
  return rows
    .filter((r) => r.kind !== '-')
    .map((r) => r.text)
    .join('\n');
}

function oldTextOf(rows: readonly LedgerRow[]) {
  const lines: string[] = [];
  for (const row of rows) if (row.old !== null) lines[row.old - 1] = row.text;
  return Array.from(lines, (line) => line ?? '').join('\n');
}

function createLedgerSource(pr: string, readers: LedgerReaders): LedgerSource {
  const files = new Map<string, Promise<LedgerFileState>>();
  async function load(path: string): Promise<LedgerFileState> {
    const diff = await readers.readDiff(pr, path).catch(() => null);
    const changed = Boolean(diff?.ok && diff.diff && !diff.binary);
    const rows = changed && diff ? rowsOfDiff(diff.diff) : [];
    const cut = changed && Boolean(diff?.truncated);
    const partial = cut || (changed && Boolean(diff?.partial));
    if (changed && !partial) return { changed, rows, text: newTextOf(rows), oldText: oldTextOf(rows), partial, cut, gone: isGoneFile(rows), clipped: false };
    const file = await readers.readFile(pr, path).catch(() => null);
    const readable = file?.ok && !file.binary ? file : null;
    const clipped = readable ? readable.truncated : partial;
    const gone = isGoneFile(rows) && (cut ? !readable || readable.version === 'before' : true);
    if (!gone) return { changed, rows, text: readable ? readable.text : null, oldText: changed ? oldTextOf(rows) : null, partial, cut, gone, clipped };
    return { changed, rows, text: '', oldText: readable?.version === 'before' ? readable.text : oldTextOf(rows), partial, cut, gone, clipped };
  }
  return {
    scope: isLocalId(pr) ? 'comparison' : 'PR',
    file(path) {
      const known = files.get(path);
      if (known) return known;
      const loaded = load(path);
      files.set(path, loaded);
      return loaded;
    },
  };
}

function changedLines(rows: readonly LedgerRow[]) {
  const now = new Set<number>();
  const old = new Set<number>();
  for (const row of rows) {
    if (row.kind === '+' && row.now !== null) now.add(row.now);
    if (row.kind === '-' && row.old !== null) old.add(row.old);
  }
  return { now, old };
}

function spansOf(state: LedgerFileState, anchor: LedgerAnchor): AnchorSpans {
  if (anchor.symbol === null) return state.gone ? { now: [], old: [WHOLE_FILE] } : { now: [WHOLE_FILE], old: [] };
  const changed = changedLines(state.rows);
  const now = state.text === null ? NO_HIT : symbolHit(state.text, anchor.symbol, anchor.path, changed.now);
  const old = state.oldText === null ? NO_HIT : symbolHit(state.oldText, anchor.symbol, anchor.path, changed.old);
  if (now.defined || (!old.defined && now.spans.length) || (state.clipped && !state.gone)) return { now: now.spans, old: [] };
  return { now: now.spans, old: old.spans };
}

function touches(row: LedgerRow, spans: readonly Span[], oldSpans: readonly Span[]) {
  const inside = (line: number, within: readonly Span[]) => within.some(([a, b]) => line >= a && line <= b);
  if (row.kind === '+') return inside(row.now ?? 0, spans);
  if (row.kind === '-') return inside(row.at, spans) || inside(row.at - 1, spans) || inside(row.old ?? 0, oldSpans);
  return false;
}

function pickRows(rows: readonly LedgerRow[], spans: readonly Span[], oldSpans: readonly Span[] = []): (LedgerRow | null)[] {
  const keep = new Set<number>();
  rows.forEach((row, at) => {
    if (!touches(row, spans, oldSpans)) return;
    for (let j = Math.max(0, at - DIFF_CONTEXT); j <= Math.min(rows.length - 1, at + DIFF_CONTEXT); j++) keep.add(j);
  });
  const out: (LedgerRow | null)[] = [];
  let last = -2;
  for (const at of [...keep].sort((a, b) => a - b)) {
    if (last >= 0 && at !== last + 1) out.push(null);
    out.push(rows[at]);
    last = at;
  }
  return out;
}

function evidenceNote(anchors: readonly LedgerAnchor[], states: readonly LedgerFileState[], scope: LedgerSource['scope']) {
  if (!anchors.length) return null;
  const changed = states.filter((s) => s.changed).length;
  const roles = [...new Set(anchors.map((a) => a.role))].join(', ');
  const state = changed === anchors.length ? `changed in this ${scope}` : changed ? `${changed} changed in this ${scope}, ${anchors.length - changed} unchanged` : `unchanged in this ${scope}`;
  return `Evidence outside the code (${anchors.length} × ${roles}): ${state}. The full code is in the drawer.`;
}

async function factDiff(fact: LedgerFact, source: LedgerSource): Promise<FactDiff> {
  const code = fact.anchors.filter((a) => a.role === CODE_ROLE);
  const evidence = fact.anchors.filter((a) => a.role !== CODE_ROLE);
  const files = [...new Set(code.map((a) => a.path))];
  const segments: LedgerSegment[] = [];
  const notes: string[] = [];
  for (const file of files) {
    const state = await source.file(file);
    if (!state.changed) {
      notes.push(`${file}: the code is unchanged in this ${source.scope}`);
      continue;
    }
    const found = code.filter((a) => a.path === file).map((a) => spansOf(state, a));
    const rows = pickRows(state.rows, found.flatMap((s) => s.now), found.flatMap((s) => s.old));
    if (rows.length) segments.push({ file, rows, fresh: isFreshFile(state.rows) });
    else if (state.clipped || state.cut) notes.push(`${file}: the part of this file that holds the anchors of this fact was not loaded`);
    else notes.push(`${file}: the changes in this file do not touch the anchors of this fact`);
  }
  const evidenceStates = await Promise.all(evidence.map((a) => source.file(a.path)));
  const note = evidenceNote(evidence, evidenceStates, source.scope);
  if (note) notes.push(note);
  const total = segments.reduce((n, s) => n + s.rows.filter(Boolean).length, 0);
  return { segments, notes, total };
}

export { createLedgerSource, factDiff, isFreshFile, isGoneFile, pickRows, rowsOfDiff, spansOf };
export type { AnchorSpans, FactDiff, LedgerFileState, LedgerReaders, LedgerRow, LedgerSegment, LedgerSource };
