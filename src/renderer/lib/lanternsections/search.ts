import type { LanternMap, PrimitiveGroup } from '@main/lantern';
import { msg } from '@shared/lang/messages';
import { PRIMITIVES_SECTION } from '@shared/lantern-kinds';
import type { DecisionKind } from '@shared/lantern-kinds';
import { esc } from '../lanternctx';
import { adrEntries } from './adr';
import type { CiteCtx } from './common';
import { bandHtml, bandsOf } from './decision-bands';
import type { DecisionEntry } from './decision-entry';
import { CLEAR, IMPORTANCE_ANY, IMPORTANCE_LABEL, KIND_ALL, KIND_LABEL, WITHOUT_IMPORTANCE, countsOf, emptyFor, kindsIn, levelsIn, matchesQuery, passes, reconcile } from './decision-filter';
import type { DecisionFilter, ImportanceFilter, KindFilter } from './decision-filter';
import { primitiveEntries } from './primitives';

interface DecisionPanel {
  id: 'decisions';
  type: 'decisions';
  file: string;
  platform: null;
  title: null;
  intro: null;
}

const DECISIONS_PANEL: DecisionPanel = { id: 'decisions', type: 'decisions', file: '', platform: null, title: null, intro: null };

const CLEAR_LABEL = { [CLEAR.kind]: () => msg('decisions.clearKind'), [CLEAR.importance]: () => msg('decisions.clearImportance') };

function decisionEntries(data: LanternMap, platform: string, ctx: CiteCtx): DecisionEntry[] {
  return [...primitiveEntries(data, platform, ctx), ...adrEntries(data, ctx)];
}

function hasDecisions(data: LanternMap, platform: string) {
  return data.adrs.length > 0 || data.sections.some((s) => s.type === PRIMITIVES_SECTION && (!platform || !s.platform || s.platform === platform));
}

function copyText(entry: DecisionEntry) {
  return `${entry.path}\n${entry.id}\n\n${entry.text}`;
}

function chipHtml(name: string, value: string, label: string, count: number, attrs: { input: string; count: string }, tip = '') {
  const checked = value === KIND_ALL || value === IMPORTANCE_ANY ? ' checked' : '';
  const hint = tip ? ` data-tip="${esc(tip)}"` : '';
  return `<label class="dx-kind"${hint}><input type="radio" name="${name}" value="${value}" ${attrs.input}${checked}><span>${esc(label)}</span> <em ${attrs.count}="${value}">${count}</em></label>`;
}

function kindsHtml(entries: DecisionEntry[]) {
  const kinds = kindsIn(entries);
  if (kinds.length < 2) return '';
  const chips = ([KIND_ALL, ...kinds] as KindFilter[]).map((kind) => chipHtml('kind', kind, KIND_LABEL[kind](), kind === KIND_ALL ? entries.length : entries.filter((e) => e.kind === kind).length, { input: 'data-dec-kind-input', count: 'data-dec-count' }));
  return `<fieldset class="dx-kinds"><legend>${msg('decisions.kindsLabel')}</legend>${chips.join('')}</fieldset>`;
}

function importanceHtml(entries: DecisionEntry[]) {
  const levels = levelsIn(entries);
  if (!levels.length) return '';
  const primitives = entries.filter((e) => e.importance);
  const chips = ([IMPORTANCE_ANY, ...levels] as ImportanceFilter[]).map((level) =>
    chipHtml('importance', level, IMPORTANCE_LABEL[level](), level === IMPORTANCE_ANY ? entries.length : primitives.filter((e) => e.importance === level).length, { input: 'data-dec-importance-input', count: 'data-dec-importance-count' }),
  );
  return `<fieldset class="dx-importance" data-tip="${esc(msg('decisions.importanceTip'))}"><legend>${msg('decisions.importanceLabel')}</legend><span class="dx-filter-label" aria-hidden="true">${msg('decisions.importanceLabel')}</span>${chips.join('')}</fieldset>`;
}

function decisionsBody(entries: DecisionEntry[], groups: PrimitiveGroup[]) {
  const search = `<label class="dx-search">${msg('decisions.searchLabel')}<input type="search" name="query" data-dec-filter autocomplete="off" placeholder="${msg('decisions.searchPlaceholder')}"></label>`;
  const pickers = kindsHtml(entries) + importanceHtml(entries);
  return (
    `<div class="dx-root"><form class="dx-filter" data-dec-form>${search}${pickers ? `<div class="dx-pickers">${pickers}</div>` : ''}</form>` +
    bandsOf(entries, groups).map(bandHtml).join('') +
    `<div class="dx-empty" hidden><p class="dx-empty-title"></p><p class="dx-empty-hint"></p><div class="dx-empty-actions"></div></div></div>`
  );
}

function syncInputs(root: ParentNode, selector: string, chosen: string, disabled: (value: string) => boolean, counts: Map<string, number>, countAttr: string) {
  for (const input of root.querySelectorAll<HTMLInputElement>(selector)) {
    input.checked = input.value === chosen;
    input.disabled = disabled(input.value);
    const chip = input.closest('label')?.querySelector<HTMLElement>(`[${countAttr}]`);
    if (chip) chip.textContent = String(counts.get(input.value) ?? 0);
  }
}

function showEmpty(root: ParentNode, filter: DecisionFilter, shown: number, matchingQuery: number) {
  const empty = root.querySelector<HTMLElement>('.dx-empty');
  if (!empty) return;
  empty.hidden = shown > 0;
  if (shown > 0) return;
  const text = emptyFor(filter, matchingQuery);
  const set = (selector: string, value: string) => {
    const el = empty.querySelector(selector);
    if (el) el.textContent = value;
  };
  set('.dx-empty-title', text.title);
  set('.dx-empty-hint', text.hint);
  const actions = empty.querySelector<HTMLElement>('.dx-empty-actions');
  const targets = text.clear.join(',');
  if (actions && actions.dataset.targets !== targets) {
    actions.dataset.targets = targets;
    actions.innerHTML = text.clear.map((target) => `<button type="button" class="dx-clear" data-dec-clear="${target}">${esc(CLEAR_LABEL[target]())}</button>`).join('');
  }
}

function applyDecisionFilter(root: ParentNode, entries: DecisionEntry[], requested: DecisionFilter): DecisionFilter {
  const filter = reconcile(requested, entries);
  const byKey = new Map(entries.map((e) => [e.key, e]));
  const counts = countsOf(entries, filter);
  for (const item of root.querySelectorAll<HTMLElement>('[data-dec-key]')) {
    const entry = byKey.get(item.dataset.decKey ?? '');
    item.hidden = !entry || !passes(entry, filter);
  }
  for (const group of root.querySelectorAll<HTMLElement>('[data-dec-group]')) {
    const count = group.querySelectorAll('[data-dec-key]:not([hidden])').length;
    group.hidden = count === 0;
    const label = group.querySelector('.dx-group-count');
    if (label) label.textContent = String(count);
  }
  syncInputs(root, '[data-dec-kind-input]', filter.kind, (value) => WITHOUT_IMPORTANCE.includes(value as KindFilter) && filter.importance !== IMPORTANCE_ANY, counts.kinds, 'data-dec-count');
  syncInputs(root, '[data-dec-importance-input]', filter.importance, (value) => value !== IMPORTANCE_ANY && WITHOUT_IMPORTANCE.includes(filter.kind), counts.levels, 'data-dec-importance-count');
  showEmpty(root, filter, counts.shown, counts.matchingQuery);
  return filter;
}

export { DECISIONS_PANEL, IMPORTANCE_ANY, KIND_ALL, applyDecisionFilter, copyText, decisionEntries, decisionsBody, hasDecisions, matchesQuery };
export type { DecisionEntry, DecisionFilter, DecisionKind, DecisionPanel, ImportanceFilter, KindFilter };
