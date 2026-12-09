import type { PrFileDiff } from '../../main/lantern-prdiff';
import type { PrFile } from '../../main/lantern-prfile';
import { CODE_ROLE } from '../../shared/lantern-facts';
import type { LedgerAnchor, LedgerFact } from '../../shared/lantern-facts';
import { parseDiffRows } from './codeview';
import { symbolSpans } from './lanternledgerspans';
import type { Span } from './lanternledgerspans';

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
  clipped: boolean;
}

interface LedgerSource {
  file(path: string): Promise<LedgerFileState>;
}

interface LedgerReaders {
  readDiff(pr: string, path: string): Promise<PrFileDiff>;
  readFile(pr: string, path: string): Promise<PrFile>;
}

const DIFF_CONTEXT = 2;
const WHOLE_FILE: Span = [1, Number.POSITIVE_INFINITY];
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

function newTextOf(rows: readonly LedgerRow[]) {
  return rows
    .filter((r) => r.kind !== '-')
    .map((r) => r.text)
    .join('\n');
}

function createLedgerSource(pr: string, readers: LedgerReaders): LedgerSource {
  const files = new Map<string, Promise<LedgerFileState>>();
  async function load(path: string): Promise<LedgerFileState> {
    const diff = await readers.readDiff(pr, path).catch(() => null);
    const changed = Boolean(diff?.ok && diff.diff && !diff.binary);
    const clippedDiff = changed && Boolean(diff?.truncated);
    const rows = changed && diff ? rowsOfDiff(diff.diff) : [];
    if (changed && !clippedDiff) return { changed, rows, text: newTextOf(rows), clipped: false };
    const file = await readers.readFile(pr, path).catch(() => null);
    const readable = file?.ok && !file.binary;
    return { changed, rows, text: readable ? file.text : null, clipped: clippedDiff || Boolean(readable && file.truncated) };
  }
  return {
    file(path) {
      const known = files.get(path);
      if (known) return known;
      const loaded = load(path);
      files.set(path, loaded);
      return loaded;
    },
  };
}

function spansOf(state: LedgerFileState, anchor: LedgerAnchor): Span[] {
  if (anchor.symbol === null) return [WHOLE_FILE];
  if (state.text === null) return [];
  return symbolSpans(state.text, anchor.symbol, anchor.path);
}

function touches(row: LedgerRow, spans: readonly Span[]) {
  const inside = (line: number) => spans.some(([a, b]) => line >= a && line <= b);
  if (row.kind === '+') return inside(row.now ?? 0);
  if (row.kind === '-') return inside(row.at) || inside(row.at - 1);
  return false;
}

function pickRows(rows: readonly LedgerRow[], spans: readonly Span[]): (LedgerRow | null)[] {
  const keep = new Set<number>();
  rows.forEach((row, at) => {
    if (!touches(row, spans)) return;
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

function evidenceNote(anchors: readonly LedgerAnchor[], states: readonly LedgerFileState[]) {
  if (!anchors.length) return null;
  const changed = states.filter((s) => s.changed).length;
  const roles = [...new Set(anchors.map((a) => a.role))].join(', ');
  const state = changed === anchors.length ? 'changed in this PR' : changed ? `${changed} changed in this PR, ${anchors.length - changed} unchanged` : 'unchanged in this PR';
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
      notes.push(`${file}: the code is unchanged in this PR`);
      continue;
    }
    const spans = code.filter((a) => a.path === file).flatMap((a) => spansOf(state, a));
    const rows = pickRows(state.rows, spans);
    if (rows.length) segments.push({ file, rows, fresh: isFreshFile(state.rows) });
    else notes.push(`${file}: the changes in this file do not touch the anchors of this fact`);
  }
  const evidenceStates = await Promise.all(evidence.map((a) => source.file(a.path)));
  const note = evidenceNote(evidence, evidenceStates);
  if (note) notes.push(note);
  const total = segments.reduce((n, s) => n + s.rows.filter(Boolean).length, 0);
  return { segments, notes, total };
}

export { createLedgerSource, factDiff, isFreshFile, pickRows, rowsOfDiff, spansOf };
export type { FactDiff, LedgerFileState, LedgerReaders, LedgerRow, LedgerSegment, LedgerSource };
