import { CODE_ROLE } from '../../shared/lantern-facts';
import type { LedgerAnchor, LedgerFact } from '../../shared/lantern-facts';
import { spansOf } from './lanternledgerdiff';
import type { LedgerFileState, LedgerSource } from './lanternledgerdiff';
import type { Span } from './lanternledgerspans';

interface CodeLine {
  n: number;
  text: string;
  added: boolean;
}

interface LedgerDrawer {
  el: HTMLElement;
  open(fact: LedgerFact): void;
  close(): void;
  isOpen(): boolean;
}

const SPAN_CONTEXT = 2;
const MAX_SPANS = 4;
const MAX_SPAN_LINES = 70;
const ROLE_LABEL: Record<string, string> = { code: 'Code', test: 'Test', doc: 'Doc', context: 'Context' };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') {
  const node = document.createElement(tag);
  node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function linesOf(state: LedgerFileState): CodeLine[] {
  if (state.changed) return state.rows.filter((r) => r.kind !== '-').map((r) => ({ n: r.now ?? 0, text: r.text, added: r.kind === '+' }));
  return (state.text ?? '').replace(/\r\n/g, '\n').split('\n').map((text, at) => ({ n: at + 1, text, added: false }));
}

function windowOf(lines: readonly CodeLine[], [from, to]: Span) {
  const start = Math.max(1, from - SPAN_CONTEXT);
  const end = Math.min(lines.length, to + SPAN_CONTEXT);
  const slice = lines.slice(start - 1, end);
  return { rows: slice.slice(0, MAX_SPAN_LINES), clipped: slice.length > MAX_SPAN_LINES, inside: [from, to] as Span };
}

function lineEl(line: CodeLine, [from, to]: Span) {
  const row = el('div', `lt-ledger-line${line.added ? ' is-added' : ''}${line.n >= from && line.n <= to ? ' is-anchored' : ''}`);
  row.append(el('span', 'lt-ledger-ln', String(line.n)), el('code', 'lt-ledger-src', line.text));
  return row;
}

function partEl(lines: readonly CodeLine[], span: Span) {
  const part = el('div', 'lt-ledger-part');
  const { rows, clipped, inside } = windowOf(lines, span);
  part.append(...rows.map((line) => lineEl(line, inside)));
  if (clipped) part.append(el('p', 'lt-ledger-clip', `Only the first ${MAX_SPAN_LINES} lines of this part are shown.`));
  return part;
}

function anchorLabel(anchor: LedgerAnchor) {
  return anchor.symbol ?? 'whole file';
}

function createLedgerDrawer(source: LedgerSource, onClose: () => void): LedgerDrawer {
  const root = el('aside', 'lt-ledger-drawer');
  root.hidden = true;
  root.setAttribute('aria-label', 'Code behind the fact');
  const head = el('header', 'lt-ledger-drawer-head');
  const title = el('p', 'lt-ledger-drawer-fact');
  const close = el('button', 'lt-ledger-close', 'Close');
  close.type = 'button';
  close.dataset.ledgerClose = '';
  head.append(title, close);
  const body = el('div', 'lt-ledger-drawer-body');
  const list = el('ul', 'lt-ledger-anchors');
  const code = el('div', 'lt-ledger-code');
  body.append(list, code);
  root.append(head, body);
  let fact: LedgerFact | null = null;
  let shown = -1;

  async function paintAnchor(anchor: LedgerAnchor, at: number) {
    shown = at;
    list.querySelectorAll('button').forEach((b, i) => {
      b.setAttribute('aria-current', String(i === at));
    });
    const path = el('p', 'lt-ledger-code-path', anchor.path);
    code.replaceChildren(path, el('p', 'lt-ledger-clip', 'Loading the code…'));
    const state = await source.file(anchor.path);
    if (shown !== at || !fact) return;
    if (state.text === null) return code.replaceChildren(path, el('p', 'lt-ledger-clip', 'This file cannot be read in this pull request.'));
    const lines = linesOf(state);
    const spans = spansOf(state, anchor).slice(0, MAX_SPANS);
    const parts = spans.length ? spans.map((span) => partEl(lines, span)) : [el('p', 'lt-ledger-clip', `The symbol ${anchorLabel(anchor)} is not in this file.`)];
    code.replaceChildren(path, ...parts);
  }

  function select(at: number) {
    const anchor = fact?.anchors[at];
    if (anchor) void paintAnchor(anchor, at);
  }

  function open(next: LedgerFact) {
    fact = next;
    title.textContent = next.say;
    list.replaceChildren(
      ...next.anchors.map((anchor, at) => {
        const item = el('li', 'lt-ledger-anchor');
        const button = el('button', 'lt-ledger-anchor-btn');
        button.type = 'button';
        button.dataset.ledgerAnchor = String(at);
        button.append(el('span', `lt-ledger-role is-${anchor.role}`, ROLE_LABEL[anchor.role] ?? anchor.role), el('span', 'lt-ledger-anchor-file', anchor.path), el('span', 'lt-ledger-anchor-sym', anchorLabel(anchor)));
        item.append(button);
        return item;
      }),
    );
    root.hidden = false;
    select(Math.max(0, next.anchors.findIndex((a) => a.role === CODE_ROLE)));
  }

  function shut() {
    fact = null;
    shown = -1;
    root.hidden = true;
    onClose();
  }

  root.addEventListener('click', (ev) => {
    const target = ev.target as Element;
    if (target.closest('button[data-ledger-close]')) return shut();
    const pick = target.closest<HTMLElement>('button[data-ledger-anchor]');
    if (pick) select(Number(pick.dataset.ledgerAnchor));
  });
  root.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    ev.stopPropagation();
    shut();
  });

  return { el: root, open, close: shut, isOpen: () => !root.hidden };
}

export { createLedgerDrawer };
export type { LedgerDrawer };
