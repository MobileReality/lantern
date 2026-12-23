import ACCESS_ICON from '@renderer/assets/icons/panel-access.svg';
import DATA_ICON from '@renderer/assets/icons/panel-data.svg';
import DECISIONS_ICON from '@renderer/assets/icons/panel-decisions.svg';
import FACTS_ICON from '@renderer/assets/icons/panel-facts.svg';
import STATES_ICON from '@renderer/assets/icons/panel-states.svg';
import type { LanternMap, LanternSection, PrimitiveGroup } from '@main/lantern';
import { PRIMITIVES_SECTION } from '@shared/lantern-kinds';
import { esc } from '../lanternctx';
import { platformLabel } from '../lanternscope';
import { panelToggleHtml } from '../lanterntoolbar';
import { dbRenderer } from './db';
import { factsRenderer } from './facts';
import { rbacRenderer } from './rbac';
import { statesRenderer } from './states';
import { fieldText } from './common';
import type { CiteCtx, Renderer, SectionCtx } from './common';
import { primitiveGroups } from './primitives';
import { DECISIONS_PANEL, decisionEntries, decisionsBody, hasDecisions } from './search';
import type { DecisionEntry, DecisionPanel } from './search';

type PanelSection = Exclude<LanternSection, { type: typeof PRIMITIVES_SECTION }>;

const RENDERERS: { [T in PanelSection['type']]: Renderer<Extract<PanelSection, { type: T }>> } = {
  rbac: rbacRenderer,
  states: statesRenderer,
  db: dbRenderer,
  facts: factsRenderer,
};

const SECTION_ICONS: { [T in PanelSection['type']]: string } = {
  rbac: ACCESS_ICON,
  states: STATES_ICON,
  db: DATA_ICON,
  facts: FACTS_ICON,
};

const DECISIONS_LABEL = 'Decisions';

type Panel = PanelSection | DecisionPanel;

function rendererOf(sec: PanelSection) {
  return RENDERERS[sec.type] as Renderer<PanelSection>;
}

function sectionsIn(data: LanternMap, platform: string): Panel[] {
  const sections = data.sections.filter((s): s is PanelSection => s.type !== PRIMITIVES_SECTION && (!platform || !s.platform || s.platform === platform));
  return hasDecisions(data, platform) ? [...sections, DECISIONS_PANEL] : sections;
}

function decisionsIn(data: LanternMap, platform: string, mapped: Set<string>, canOpenCode = false, lender: Pick<CiteCtx, 'from' | 'dropped'> = {}) {
  return decisionEntries(data, platform, { mapped, canOpenCode, ...lender });
}

function withLent(entries: DecisionEntry[], lent: DecisionEntry | null) {
  return lent ? [...entries.filter((e) => e.kind !== lent.kind || e.id !== lent.id), lent] : entries;
}

function groupsWith(groups: PrimitiveGroup[], lent: DecisionEntry | null) {
  return lent?.group && !groups.some((g) => g.id === lent.group) ? [...groups, { id: lent.group, label: lent.groupLabel }] : groups;
}

function countOf(sec: Panel, data: LanternMap, platform: string) {
  return sec.type === 'decisions' ? decisionsIn(data, platform, new Set()).length : rendererOf(sec).count(sec);
}

function barHtml(data: LanternMap, platform: string, sections: Panel[], open: string | null) {
  if (!sections.length) return '';
  const buttons = sections
    .map((s) => {
      const label = s.type === 'decisions' ? DECISIONS_LABEL : rendererOf(s).label;
      const noun = s.type === 'decisions' ? 'entries' : rendererOf(s).noun;
      const count = countOf(s, data, platform);
      const tip = `${s.title ?? label} · ${count} ${noun}`;
      const attrs = `data-section="${esc(s.id)}" aria-pressed="${s.id === open}" data-tip="${esc(tip)}"`;
      return panelToggleHtml({ icon: s.type === 'decisions' ? DECISIONS_ICON : SECTION_ICONS[s.type], label, kind: 'lt-sec', attrs, count });
    })
    .join('');
  return `<div class="lt-secbar" role="toolbar" aria-label="Project sections">${buttons}</div>`;
}

function headHtml(kind: string, title: string, scope: string, count: string) {
  return (
    `<header class="sx-head"><span class="sx-kind">${esc(kind)}</span><h2>${title}</h2>${scope}<span class="sx-count">${count}</span>` +
    '<button class="sx-close" data-close="1" aria-label="Close section" data-tip="Close (Esc)">×</button></header>'
  );
}

function overlayHtml(data: LanternMap, platform: string, sec: Panel, mapped: Set<string>, canOpenCode = false, lent: DecisionEntry | null = null) {
  if (sec.type === 'decisions') {
    const entries = withLent(decisionsIn(data, platform, mapped, canOpenCode), lent);
    return `${headHtml(DECISIONS_LABEL, esc('Primitives and decisions'), '', `${entries.length} entries`)}<div class="sx-body">${decisionsBody(entries, groupsWith(primitiveGroups(data, platform), lent))}</div>`;
  }
  const r = rendererOf(sec);
  const ctx: SectionCtx = { data, sec, mapped, canOpenCode };
  const title = sec.title ? fieldText(ctx, 'title', sec.title) : esc(r.label);
  const scope = sec.platform ? `<span class="sx-badge">${esc(platformLabel(data, sec.platform) || sec.platform)}</span>` : '';
  const intro = sec.intro ? `<p class="sx-intro">${fieldText(ctx, 'intro', sec.intro)}</p>` : '';
  return `${headHtml(r.label, title, scope, `${countOf(sec, data, platform)} ${r.noun}`)}<div class="sx-body">${intro}${r.body(ctx, sec)}</div>`;
}

export { barHtml, decisionsIn, overlayHtml, sectionsIn, withLent };
