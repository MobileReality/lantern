import type { LanternPr } from '../../main/lantern';
import { ADR_KIND, PRIMITIVE_KIND } from '@shared/lantern-kinds';
import type { DecisionKind } from '@shared/lantern-kinds';
import { copyText } from './lanternsections/search';
import type { DecisionEntry } from './lanternsections/search';

interface DecisionRowItem {
  kind: DecisionKind;
  verb: string;
  id: string;
  line: string;
  tip: string;
  copy: string | null;
}

const UNKNOWN_LINE = 'not in the map';
const COPY_LABEL = 'Copy';
const COPIED_LABEL = 'Copied';
const COPIED_MS = 1200;

function itemOf(kind: DecisionKind, verb: string, id: string, entries: DecisionEntry[]): DecisionRowItem {
  const entry = entries.find((e) => e.kind === kind && e.id === id);
  if (!entry) return { kind, verb, id, line: UNKNOWN_LINE, tip: `The map has no ${kind === ADR_KIND ? 'decision' : 'primitive'} named ${id}`, copy: null };
  return { kind, verb, id, line: entry.line, tip: entry.text, copy: copyText(entry) };
}

function decisionRowItems(pr: Pick<LanternPr, 'primitives' | 'adrs'>, entries: DecisionEntry[]): DecisionRowItem[] {
  return [...(pr.primitives ?? []).map((ref) => itemOf(PRIMITIVE_KIND.prim, ref.use, ref.id, entries)), ...(pr.adrs ?? []).map((ref) => itemOf(ADR_KIND, ref.action, ref.slug, entries))];
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function copyButton(item: DecisionRowItem, text: string) {
  const button = el('button', 'lt-decision-copy', COPY_LABEL);
  button.type = 'button';
  button.dataset.tip = 'Copy path, id and text to paste into an agent chat';
  button.addEventListener('click', () => {
    void navigator.clipboard.writeText(text).then(() => {
      button.textContent = COPIED_LABEL;
      setTimeout(() => {
        button.textContent = COPY_LABEL;
      }, COPIED_MS);
    });
  });
  button.setAttribute('aria-label', `Copy ${item.id}`);
  return button;
}

function decisionRowBlock(items: DecisionRowItem[] | undefined) {
  if (!items?.length) return null;
  const row = el('div', 'lt-decision-row');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Primitives and decisions this pull request records');
  for (const item of items) {
    const one = el('span', 'lt-decision');
    one.dataset.decKind = item.kind;
    one.dataset.decId = item.id;
    one.dataset.unknown = String(item.copy === null);
    one.dataset.tip = item.tip;
    one.append(el('span', 'lt-decision-verb', item.verb), el('b', 'lt-decision-id', item.id), el('span', 'lt-decision-line', item.line));
    if (item.copy !== null) one.append(copyButton(item, item.copy));
    row.append(one);
  }
  return row;
}

function sameDecisions(a: DecisionRowItem[] | undefined, b: DecisionRowItem[] | undefined) {
  const key = (items: DecisionRowItem[] | undefined) => (items ?? []).map((i) => `${i.kind}\n${i.verb}\n${i.id}\n${i.copy ?? ''}`).join('\n\n');
  return key(a) === key(b);
}

export { decisionRowBlock, decisionRowItems, sameDecisions };
export type { DecisionRowItem };
