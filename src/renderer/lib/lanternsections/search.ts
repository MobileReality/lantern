import type { LanternCite, LanternMap } from '@main/lantern';
import { msg } from '@shared/lang/messages';
import { PRIMITIVES_SECTION } from '@shared/lantern-kinds';
import type { DecisionKind } from '@shared/lantern-kinds';
import { esc } from '../lanternctx';
import { adrEntries } from './adr';
import type { CiteCtx } from './common';
import { primitiveEntries } from './primitives';

interface DecisionEntry {
  key: string;
  kind: DecisionKind;
  id: string;
  path: string;
  features: string[];
  cites: LanternCite[];
  line: string;
  text: string;
  html: string;
}

interface DecisionPanel {
  id: 'decisions';
  type: 'decisions';
  file: string;
  platform: null;
  title: null;
  intro: null;
}

const DECISIONS_PANEL: DecisionPanel = { id: 'decisions', type: 'decisions', file: '', platform: null, title: null, intro: null };

function decisionEntries(data: LanternMap, platform: string, ctx: CiteCtx): DecisionEntry[] {
  return [...primitiveEntries(data, platform, ctx), ...adrEntries(data, ctx)];
}

function hasDecisions(data: LanternMap, platform: string) {
  return data.adrs.length > 0 || data.sections.some((s) => s.type === PRIMITIVES_SECTION && (!platform || !s.platform || s.platform === platform));
}

function haystackOf(entry: DecisionEntry) {
  return [entry.id, entry.path, entry.text, ...entry.features, ...entry.cites.map((c) => `${c.path}${c.symbol ? `#${c.symbol}` : ''}`)].join('\n').toLocaleLowerCase();
}

function matchesQuery(entry: DecisionEntry, query: string) {
  const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const haystack = haystackOf(entry);
  return terms.every((term) => haystack.includes(term));
}

function copyText(entry: DecisionEntry) {
  return `${entry.path}\n${entry.id}\n\n${entry.text}`;
}

function decisionsBody(entries: DecisionEntry[]) {
  const list = entries.map((entry) => `<li data-dec-key="${esc(entry.key)}">${entry.html}</li>`).join('');
  return (
    `<form class="dx-filter" data-dec-form><label>${msg('decisions.searchLabel')}<input type="search" name="query" data-dec-filter autocomplete="off" placeholder="${msg('decisions.searchPlaceholder')}"></label></form>` +
    `<ul class="dx-list">${list}</ul><p class="dx-empty" hidden>${msg('decisions.empty')}</p>`
  );
}

function applyDecisionFilter(root: ParentNode, entries: DecisionEntry[], query: string) {
  let shown = 0;
  for (const item of root.querySelectorAll<HTMLElement>('[data-dec-key]')) {
    const entry = entries.find((e) => e.key === item.dataset.decKey);
    const match = !!entry && matchesQuery(entry, query);
    item.hidden = !match;
    if (match) shown += 1;
  }
  const empty = root.querySelector<HTMLElement>('.dx-empty');
  if (empty) empty.hidden = shown > 0;
}

export { DECISIONS_PANEL, applyDecisionFilter, copyText, decisionEntries, decisionsBody, hasDecisions, matchesQuery };
export type { DecisionEntry, DecisionKind, DecisionPanel };
