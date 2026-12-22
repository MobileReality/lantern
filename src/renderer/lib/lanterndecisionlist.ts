import COPIED_ICON from '@renderer/assets/icons/verify-done.svg';
import COPY_ICON from '@renderer/assets/icons/copy.svg';
import type { LanternPr } from '@main/lantern';
import { msg } from '@shared/lang/messages';
import { ADR_KIND, PRIMITIVE_IMPORTANCE, PRIMITIVE_KIND, PRIMITIVE_USE } from '@shared/lantern-kinds';
import type { AdrAction, DecisionKind, PrimitiveImportance, PrimitiveUse } from '@shared/lantern-kinds';
import { copyText } from './lanternsections/search';
import type { DecisionEntry } from './lanternsections/search';
import { el } from './util';

interface DecisionListItem {
  kind: DecisionKind;
  verb: PrimitiveUse | AdrAction;
  id: string;
  key: string | null;
  importance: PrimitiveImportance | null;
  changed: boolean;
  tip: string;
  copy: string | null;
}

interface DecisionListOptions {
  pr: string;
  place: 'side' | 'ledger';
  open(key: string, from: HTMLElement): void;
}

const FIRST_SHOWN = 5;
const COPIED_MS = 1200;
const IMPORTANCE_RANK: Record<PrimitiveImportance, number> = { [PRIMITIVE_IMPORTANCE.core]: 0, [PRIMITIVE_IMPORTANCE.normal]: 1, [PRIMITIVE_IMPORTANCE.niche]: 2 };
const expanded = new Set<string>();

function itemOf(kind: DecisionKind, verb: PrimitiveUse | AdrAction, id: string, entries: DecisionEntry[]): DecisionListItem {
  const entry = entries.find((e) => e.kind === kind && e.id === id);
  const changed = verb !== PRIMITIVE_USE.used;
  if (!entry) return { kind, verb, id, key: null, importance: null, changed, tip: kind === ADR_KIND ? msg('decisions.unknownDecision', { id }) : msg('decisions.unknownPrimitive', { id }), copy: null };
  return { kind, verb, id, key: entry.key, importance: entry.importance, changed, tip: entry.text, copy: copyText(entry) };
}

function rankOf(item: DecisionListItem) {
  if (item.kind === ADR_KIND) return -1;
  return IMPORTANCE_RANK[item.importance ?? PRIMITIVE_IMPORTANCE.normal];
}

function decisionListItems(pr: Pick<LanternPr, 'primitives' | 'adrs'>, entries: DecisionEntry[]): DecisionListItem[] {
  const items = [...(pr.adrs ?? []).map((ref) => itemOf(ADR_KIND, ref.action, ref.slug, entries)), ...(pr.primitives ?? []).map((ref) => itemOf(PRIMITIVE_KIND.prim, ref.use, ref.id, entries))];
  return items.map((item, at) => ({ item, at })).sort((a, b) => rankOf(a.item) - rankOf(b.item) || a.at - b.at).map(({ item }) => item);
}

function copyButton(item: DecisionListItem, text: string) {
  const button = el('button', 'lt-decision-copy');
  button.type = 'button';
  const rest = () => {
    button.dataset.tip = msg('decisions.copyTip');
    button.setAttribute('aria-label', msg('decisions.copyAria', { id: item.id }));
    delete button.dataset.copied;
    button.innerHTML = COPY_ICON;
  };
  rest();
  button.addEventListener('click', () => {
    void navigator.clipboard.writeText(text).then(() => {
      button.dataset.copied = 'true';
      button.dataset.tip = msg('decisions.copied');
      button.setAttribute('aria-label', msg('decisions.copied'));
      button.innerHTML = COPIED_ICON;
      setTimeout(rest, COPIED_MS);
    });
  });
  return button;
}

function detailOf(item: DecisionListItem) {
  const detail = el('span', 'lt-decision-detail');
  detail.append(el('span', 'lt-decision-verb', msg(`decisions.verb.${item.verb}`)));
  if (item.importance === PRIMITIVE_IMPORTANCE.core) detail.append(el('span', 'lt-decision-level', msg('decisions.importanceCore')));
  if (item.importance === PRIMITIVE_IMPORTANCE.niche) detail.append(el('span', 'lt-decision-level', msg('decisions.importanceNiche')));
  return detail;
}

function itemEl(item: DecisionListItem, open: DecisionListOptions['open']) {
  const row = el('li', 'lt-decision');
  row.dataset.decKind = item.kind;
  row.dataset.decId = item.id;
  row.dataset.decChange = String(item.changed);
  row.dataset.decVerb = item.verb;
  row.dataset.unknown = String(item.key === null);
  if (item.key) row.dataset.decKey = item.key;
  if (item.importance === PRIMITIVE_IMPORTANCE.core || item.importance === PRIMITIVE_IMPORTANCE.niche) row.dataset.decImportance = item.importance;
  const main = el('button', 'lt-decision-open');
  main.type = 'button';
  main.dataset.tip = item.tip;
  main.append(el('span', 'lt-decision-name', item.id), detailOf(item));
  if (item.key === null) main.append(el('span', 'lt-decision-note', msg('decisions.unknownLine')));
  const key = item.key;
  if (key) main.addEventListener('click', () => open(key, main));
  else main.setAttribute('aria-disabled', 'true');
  row.append(main);
  if (item.copy !== null) row.append(copyButton(item, item.copy));
  return row;
}

function decisionListBlock(items: DecisionListItem[] | undefined, opts: DecisionListOptions) {
  if (!items?.length) return null;
  const root = el('section', 'lt-decisions');
  root.dataset.place = opts.place;
  root.dataset.pr = opts.pr;
  root.setAttribute('aria-label', msg('decisions.listLabel'));
  const head = el('h2', 'lt-decisions-head');
  head.append(el('span', 'lt-decisions-title', msg('decisions.listHeading')), el('em', 'lt-decisions-count', String(items.length)));
  const list = el('ul', 'lt-decisions-items');
  const rows = items.map((item) => itemEl(item, opts.open));
  list.append(...rows);
  root.append(head, list);
  if (items.length > FIRST_SHOWN) {
    const more = el('button', 'lt-decisions-more');
    more.type = 'button';
    const paint = () => {
      const all = expanded.has(opts.pr);
      rows.forEach((row, at) => {
        row.hidden = !all && at >= FIRST_SHOWN;
      });
      more.textContent = all ? msg('decisions.showFewer') : msg('decisions.showAll', { count: items.length });
      more.setAttribute('aria-expanded', String(all));
    };
    more.addEventListener('click', () => {
      if (!expanded.delete(opts.pr)) expanded.add(opts.pr);
      paint();
    });
    paint();
    root.append(more);
  }
  return root;
}

function identityOf(button: Element) {
  const list = button.closest<HTMLElement>('.lt-decisions')?.dataset;
  const row = button.closest<HTMLElement>('.lt-decision')?.dataset;
  return JSON.stringify([list?.pr, list?.place, row?.decKind, row?.decVerb, row?.decId]);
}

function scrollsAbove(from: HTMLElement) {
  const scrolls: [Element, number][] = [];
  for (let node = from.parentElement; node; node = node.parentElement) if (node.scrollTop) scrolls.push([node, node.scrollTop]);
  return scrolls;
}

function decisionReturn(root: HTMLElement, from: HTMLElement) {
  const identity = identityOf(from);
  const scrolls = scrollsAbove(from);
  return () => {
    const entry = from.isConnected ? from : [...root.querySelectorAll<HTMLElement>('.lt-decision-open')].find((one) => identityOf(one) === identity);
    for (const [node, top] of scrolls) node.scrollTop = top;
    entry?.focus({ preventScroll: true });
  };
}

export { decisionListBlock, decisionListItems, decisionReturn };
export type { DecisionListItem };
