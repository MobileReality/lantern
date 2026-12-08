import type { LedgerRow, LedgerSegment } from './lanternledgerdiff';

interface RowPair {
  before: LedgerRow | null;
  after: LedgerRow | null;
}

const KIND_CLASS = { '+': 'is-added', '-': 'is-removed', ' ': 'is-context' } as const;
const SIGN = { '+': '+', '-': '−', ' ': '' } as const;
const NEW_FILE_NOTE = 'New file: there is no earlier version to compare with.';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') {
  const node = document.createElement(tag);
  node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function numberOf(value: number | null) {
  return el('span', 'lt-ledger-ln', value === null ? '' : String(value));
}

function lineEl(row: LedgerRow, anchored = false) {
  const node = el('div', `lt-ledger-line ${KIND_CLASS[row.kind]}${anchored ? ' is-anchored' : ''}`);
  const old = numberOf(row.old);
  old.classList.add('is-old');
  const now = numberOf(row.now);
  now.classList.add('is-new');
  node.append(old, now, el('span', 'lt-ledger-sign', SIGN[row.kind]), el('code', 'lt-ledger-src', row.text));
  return node;
}

function cellEl(side: 'before' | 'after', row: LedgerRow | null, anchored: boolean) {
  const node = el('div', `lt-ledger-cell is-${side} ${row ? KIND_CLASS[row.kind] : 'is-blank'}${anchored ? ' is-anchored' : ''}`);
  const at = side === 'before' ? row?.old : row?.now;
  node.append(numberOf(at ?? null), el('span', 'lt-ledger-sign', row ? SIGN[row.kind] : ''), el('code', 'lt-ledger-src', row?.text ?? ''));
  return node;
}

function pairRows(rows: readonly (LedgerRow | null)[]): (RowPair | null)[] {
  const out: (RowPair | null)[] = [];
  let at = 0;
  while (at < rows.length) {
    const row = rows[at];
    if (!row) {
      out.push(null);
      at++;
    } else if (row.kind === ' ') {
      out.push({ before: row, after: row });
      at++;
    } else {
      const removed: LedgerRow[] = [];
      const added: LedgerRow[] = [];
      while (at < rows.length && rows[at]?.kind === '-') removed.push(rows[at++] as LedgerRow);
      while (at < rows.length && rows[at]?.kind === '+') added.push(rows[at++] as LedgerRow);
      for (let i = 0; i < Math.max(removed.length, added.length); i++) out.push({ before: removed[i] ?? null, after: added[i] ?? null });
    }
  }
  return out;
}

function gapEl() {
  return el('div', 'lt-ledger-gap', '⋯');
}

function unifiedEl(rows: readonly (LedgerRow | null)[]) {
  const box = el('div', 'lt-ledger-uni');
  box.append(...rows.map((row) => (row ? lineEl(row) : gapEl())));
  return box;
}

function sideBySideEl(rows: readonly (LedgerRow | null)[], isAnchored: (row: LedgerRow) => boolean = () => false, fresh = false) {
  const box = el('div', 'lt-ledger-sbs');
  const head = el('div', 'lt-ledger-pair lt-ledger-sbs-head');
  head.append(el('span', 'lt-ledger-sbs-label is-before', 'Before'), el('span', 'lt-ledger-sbs-label is-after', 'After'));
  box.append(head);
  if (fresh) {
    const note = el('div', 'lt-ledger-pair lt-ledger-sbs-new');
    note.append(el('p', 'lt-ledger-note is-new-file is-before', NEW_FILE_NOTE), el('span', 'lt-ledger-sbs-label is-after'));
    box.append(note);
  }
  for (const pair of pairRows(rows)) {
    if (!pair) {
      box.append(gapEl());
      continue;
    }
    const node = el('div', 'lt-ledger-pair');
    node.append(cellEl('before', pair.before, Boolean(pair.before && isAnchored(pair.before))), cellEl('after', pair.after, Boolean(pair.after && isAnchored(pair.after))));
    box.append(node);
  }
  return box;
}

function newFileNoteEl() {
  return el('p', 'lt-ledger-note is-new-file', NEW_FILE_NOTE);
}

function segmentRowsEl(segment: LedgerSegment, rows: readonly (LedgerRow | null)[], wide: boolean) {
  if (!rows.length) return [];
  if (!wide) return [unifiedEl(rows)];
  if (segment.fresh) return [newFileNoteEl(), unifiedEl(rows)];
  return [sideBySideEl(rows)];
}

function segmentEl(segment: LedgerSegment, rows: readonly (LedgerRow | null)[], wide: boolean) {
  const part = el('div', 'lt-ledger-diff-part');
  part.append(el('p', 'lt-ledger-code-path', segment.file), ...segmentRowsEl(segment, rows, wide));
  return part;
}

export { lineEl, newFileNoteEl, pairRows, segmentEl, sideBySideEl };
export type { RowPair };
