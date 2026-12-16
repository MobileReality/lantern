import type { LanternCite, LanternMap } from '@main/lantern';
import { msg } from '@shared/lang/messages';
import { ADR_KIND, PRIMITIVE_KIND, PRIMITIVES_SECTION } from '@shared/lantern-kinds';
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

const KIND_ALL = 'all';

type KindFilter = DecisionKind | typeof KIND_ALL;

const KIND_ORDER: DecisionKind[] = [ADR_KIND, PRIMITIVE_KIND.prim, PRIMITIVE_KIND.notprim];

const KIND_LABEL: Record<KindFilter, () => string> = {
  [KIND_ALL]: () => msg('decisions.kindAll'),
  [ADR_KIND]: () => msg('decisions.kindAdr'),
  [PRIMITIVE_KIND.prim]: () => msg('decisions.kindPrim'),
  [PRIMITIVE_KIND.notprim]: () => msg('decisions.kindNotprim'),
};

function kindChip(kind: KindFilter, count: number) {
  const checked = kind === KIND_ALL ? ' checked' : '';
  return `<label class="dx-kind"><input type="radio" name="kind" value="${kind}" data-dec-kind-input${checked}><span>${KIND_LABEL[kind]()}</span> <em data-dec-count="${kind}">${count}</em></label>`;
}

function groupHtml(kind: DecisionKind, entries: DecisionEntry[]) {
  const items = entries.map((entry) => `<li data-dec-key="${esc(entry.key)}">${entry.html}</li>`).join('');
  return `<section class="dx-group" data-dec-group="${kind}"><header class="dx-group-head"><h3>${KIND_LABEL[kind]()}</h3><span class="dx-group-count">${entries.length}</span></header><ul class="dx-list">${items}</ul></section>`;
}

function decisionsBody(entries: DecisionEntry[]) {
  const kinds = KIND_ORDER.filter((kind) => entries.some((e) => e.kind === kind));
  const chips = kinds.length > 1 ? `<fieldset class="dx-kinds"><legend>${msg('decisions.kindsLabel')}</legend>${([KIND_ALL, ...kinds] as KindFilter[]).map((kind) => kindChip(kind, kind === KIND_ALL ? entries.length : entries.filter((e) => e.kind === kind).length)).join('')}</fieldset>` : '';
  const search = `<label class="dx-search">${msg('decisions.searchLabel')}<input type="search" name="query" data-dec-filter autocomplete="off" placeholder="${msg('decisions.searchPlaceholder')}"></label>`;
  return (
    `<form class="dx-filter" data-dec-form>${search}${chips}</form>` +
    kinds.map((kind) => groupHtml(kind, entries.filter((e) => e.kind === kind))).join('') +
    `<div class="dx-empty" hidden><p class="dx-empty-title"></p><p class="dx-empty-hint">${msg('decisions.emptyHint')}</p></div>`
  );
}

function applyDecisionFilter(root: ParentNode, entries: DecisionEntry[], query: string, kind: KindFilter = KIND_ALL) {
  const byKey = new Map(entries.map((e) => [e.key, e]));
  const matching = new Map<KindFilter, number>([[KIND_ALL, 0]]);
  let shown = 0;
  for (const item of root.querySelectorAll<HTMLElement>('[data-dec-key]')) {
    const entry = byKey.get(item.dataset.decKey ?? '');
    const matches = !!entry && matchesQuery(entry, query);
    if (entry && matches) {
      matching.set(KIND_ALL, (matching.get(KIND_ALL) ?? 0) + 1);
      matching.set(entry.kind, (matching.get(entry.kind) ?? 0) + 1);
    }
    const visible = matches && (kind === KIND_ALL || entry?.kind === kind);
    item.hidden = !visible;
    if (visible) shown += 1;
  }
  for (const group of root.querySelectorAll<HTMLElement>('[data-dec-group]')) {
    const count = group.querySelectorAll('[data-dec-key]:not([hidden])').length;
    group.hidden = count === 0;
    const label = group.querySelector('.dx-group-count');
    if (label) label.textContent = String(count);
  }
  for (const chip of root.querySelectorAll<HTMLElement>('[data-dec-count]')) chip.textContent = String(matching.get(chip.dataset.decCount as KindFilter) ?? 0);
  const empty = root.querySelector<HTMLElement>('.dx-empty');
  if (!empty) return;
  empty.hidden = shown > 0;
  const title = empty.querySelector('.dx-empty-title');
  if (title) title.textContent = msg('decisions.empty', { query: query.trim() });
}

export { DECISIONS_PANEL, KIND_ALL, applyDecisionFilter, copyText, decisionEntries, decisionsBody, hasDecisions, matchesQuery };
export type { DecisionEntry, DecisionKind, DecisionPanel, KindFilter };
