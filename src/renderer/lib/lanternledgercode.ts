import { CODE_ROLE } from '../../shared/lantern-facts';
import type { LedgerAnchor, LedgerFact } from '../../shared/lantern-facts';
import type { LinePlace } from './fixrequests/model';
import { isFreshFile, spansOf } from './lanternledgerdiff';
import type { LedgerFileState, LedgerRow, LedgerSource } from './lanternledgerdiff';
import { deltaEl } from './lanternledgerdelta';
import { colourLines } from './lanternledgercolour';
import { lineEl, newFileNoteEl } from './lanternledgerlines';
import { motionAllowed } from './lanternledgermotion';
import type { Span } from './lanternledgerspans';

interface CodeLine {
  row: LedgerRow;
  gone: LedgerRow[];
  tail?: LedgerRow[];
}

interface LedgerDrawer {
  el: HTMLElement;
  backdrop: HTMLElement;
  open(fact: LedgerFact, path?: string): void;
  close(): void;
  isOpen(): boolean;
}

interface DrawerLines {
  attach(body: HTMLElement, place: LinePlace, path: string): void;
  release(): void;
}

const SPAN_CONTEXT = 2;
const MAX_SPANS = 4;
const MAX_SPAN_LINES = 70;
const BEYOND_LOADED = 'These lines are beyond the part of this file that was loaded.';
const ROLE_LABEL: Record<string, string> = { code: 'Code', test: 'Test', doc: 'Doc', context: 'Context' };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') {
  const node = document.createElement(tag);
  node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function linesOf(state: LedgerFileState): CodeLine[] {
  if (!state.changed) return (state.text ?? '').replace(/\r\n/g, '\n').split('\n').map((text, at) => ({ row: { kind: ' ', old: at + 1, now: at + 1, at: at + 1, text }, gone: [] }));
  const lines: CodeLine[] = [];
  let gone: LedgerRow[] = [];
  for (const row of state.rows) {
    if (row.kind === '-') {
      gone.push(row);
      continue;
    }
    lines.push({ row, gone });
    gone = [];
  }
  const last = lines.at(-1);
  if (last) last.tail = gone;
  return lines;
}

function windowOf(lines: readonly CodeLine[], [from, to]: Span) {
  const slice = lines.filter((line) => (line.row.now ?? 0) >= from - SPAN_CONTEXT && (line.row.now ?? 0) <= to + SPAN_CONTEXT);
  return { rows: slice.slice(0, MAX_SPAN_LINES), clipped: slice.length > MAX_SPAN_LINES, inside: [from, to] as Span };
}

function partEl(lines: readonly CodeLine[], span: Span, loadedClipped: boolean) {
  const part = el('div', 'lt-ledger-part');
  const { rows, clipped, inside } = windowOf(lines, span);
  if (!rows.length && loadedClipped) part.append(el('p', 'lt-ledger-clip', BEYOND_LOADED));
  const [from, to] = inside;
  const isAnchored = (row: LedgerRow) => (row.now ?? 0) >= from && (row.now ?? 0) <= to;
  for (const line of rows) part.append(...line.gone.map((row) => lineEl(row)), lineEl(line.row, isAnchored(line.row)), ...(line.tail ?? []).map((row) => lineEl(row)));
  if (clipped) part.append(el('p', 'lt-ledger-clip', `Only the first ${MAX_SPAN_LINES} lines of this part are shown.`));
  return part;
}

function anchorLabel(anchor: LedgerAnchor) {
  return anchor.symbol ?? 'whole file';
}

function createLedgerDrawer(source: LedgerSource, commentLines?: DrawerLines): LedgerDrawer {
  const backdrop = el('div', 'lt-ledger-backdrop');
  backdrop.hidden = true;
  const root = el('aside', 'lt-ledger-drawer');
  root.hidden = true;
  root.setAttribute('inert', '');
  root.setAttribute('aria-label', 'Code behind the fact');
  const head = el('header', 'lt-ledger-drawer-head');
  const title = el('div', 'lt-ledger-drawer-fact');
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

  function paintMotion() {
    const animated = motionAllowed();
    root.classList.toggle('is-animated', animated);
    backdrop.classList.toggle('is-animated', animated);
  }

  paintMotion();

  function place() {
    const area = root.closest('.lt-grid')?.getBoundingClientRect();
    const inset = (px: number) => `${Math.max(0, px)}px`;
    root.style.top = inset(area?.top ?? 0);
    root.style.left = inset(area?.left ?? 0);
    root.style.bottom = inset(area ? window.innerHeight - area.bottom : 0);
    backdrop.style.top = root.style.top;
    backdrop.style.left = root.style.left;
    backdrop.style.bottom = root.style.bottom;
    backdrop.style.right = inset(area ? window.innerWidth - area.right : 0);
  }

  async function paintAnchor(anchor: LedgerAnchor, at: number) {
    shown = at;
    list.querySelectorAll('button').forEach((b, i) => {
      b.setAttribute('aria-current', String(i === at));
    });
    const path = el('p', 'lt-ledger-code-path', anchor.path);
    commentLines?.release();
    code.replaceChildren(path, el('p', 'lt-ledger-clip', 'Loading the code…'));
    const state = await source.file(anchor.path);
    if (shown !== at || !fact) return;
    if (state.text === null) return code.replaceChildren(path, el('p', 'lt-ledger-clip', 'This file cannot be read in this pull request.'));
    const lines = linesOf(state);
    const spans = spansOf(state, anchor).slice(0, MAX_SPANS);
    const missing = state.clipped ? BEYOND_LOADED : `The symbol ${anchorLabel(anchor)} is not in this file.`;
    const fresh = state.changed && isFreshFile(state.rows);
    const parts = spans.length ? spans.map((span) => partEl(lines, span, state.clipped)) : [el('p', 'lt-ledger-clip', missing)];
    code.replaceChildren(path, ...(fresh ? [newFileNoteEl()] : []), ...parts);
    commentLines?.attach(code, { kind: 'drawer', fact: fact.id, say: fact.say }, anchor.path);
    void colourLines(code, anchor.path);
  }

  function select(at: number) {
    const anchor = fact?.anchors[at];
    if (anchor) void paintAnchor(anchor, at);
  }

  function open(next: LedgerFact, path?: string) {
    fact = next;
    title.replaceChildren(deltaEl(next));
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
    paintMotion();
    root.removeAttribute('inert');
    root.hidden = false;
    backdrop.hidden = false;
    place();
    const named = path === undefined ? -1 : next.anchors.findIndex((a) => a.path === path);
    select(named >= 0 ? named : Math.max(0, next.anchors.findIndex((a) => a.role === CODE_ROLE)));
  }

  function shut() {
    commentLines?.release();
    fact = null;
    shown = -1;
    paintMotion();
    root.setAttribute('inert', '');
    root.hidden = true;
    backdrop.hidden = true;
  }

  backdrop.addEventListener('click', shut);
  root.addEventListener('click', (ev) => {
    const target = ev.target as Element;
    if (target.closest('button[data-ledger-close]')) return shut();
    const pick = target.closest<HTMLElement>('button[data-ledger-anchor]');
    if (pick) select(Number(pick.dataset.ledgerAnchor));
  });

  return { el: root, backdrop, open, close: shut, isOpen: () => !root.hidden };
}

export { createLedgerDrawer };
export type { DrawerLines, LedgerDrawer };
