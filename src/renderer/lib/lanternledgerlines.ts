import { colourLines } from './lanternledgercolour';
import type { LedgerRow, LedgerSegment } from './lanternledgerdiff';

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

function gapEl() {
  return el('div', 'lt-ledger-gap', '⋯');
}

function unifiedEl(rows: readonly (LedgerRow | null)[]) {
  const box = el('div', 'lt-ledger-uni');
  box.append(...rows.map((row) => (row ? lineEl(row) : gapEl())));
  return box;
}

function newFileNoteEl() {
  return el('p', 'lt-ledger-note is-new-file', NEW_FILE_NOTE);
}

function segmentEl(segment: LedgerSegment, rows: readonly (LedgerRow | null)[]) {
  const part = el('div', 'lt-ledger-diff-part');
  part.append(el('p', 'lt-ledger-code-path', segment.file));
  if (rows.length) part.append(...(segment.fresh ? [newFileNoteEl()] : []), unifiedEl(rows));
  void colourLines(part, segment.file);
  return part;
}

export { lineEl, newFileNoteEl, segmentEl };
