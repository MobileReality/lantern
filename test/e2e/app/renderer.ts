import { mountLanternView } from '../../../src/renderer/lib/lanternview';
import { installTooltips } from '../../../src/renderer/tooltip';
import { graphFixtures } from '../../fixtures/graph/graph-fixtures';
import type { GraphFixtureName } from '../../fixtures/graph/graph-fixtures';
import { AREAS_PR_ID, areasPrDemo, areasPrGuided, readAreasFile, readAreasPrDiff, readAreasPrFile } from '../../fixtures/graph/areas-pr-demo';
import { MACRO_LAB_PR_ID, macroLabDemo, macroLabPayload } from '../../fixtures/graph/macro-lab-demo';
import { MACRO_SIZED_PR_ID, macroSized } from '../../fixtures/graph/macro-sized-demo';
import { macroSizeDemo } from '../../fixtures/graph/macro-sizes-demo';
import { PR_ID, demoGuide, prReviewDemo, readDemoFile, readDemoPrDiff, readDemoPrFile, readDemoPrOverlay, richFlow } from '../../fixtures/graph/pr-review-demo';
import { RBAC, STATES } from '../../helpers/lantern-sections';
import { ADR_ACTION, PRIMITIVE_USE, PRIMITIVES_SECTION } from '../../../src/shared/lantern-kinds';
import type { LanternAdr, PrimitivesSection } from '../../../src/main/lantern';
import type { LedgerRead } from '../../../src/shared/lantern-facts';
import { compareId } from '../../../src/shared/local-review';

import type { LanternMap } from '../../../src/main/lantern';
import macroView from '../../fixtures/lantern-macro-own-view.json';
import featureTexts from '../../../.lantern/lang/en/features.json';
import type { MacroView } from '../../../src/main/lantern-macro';
import type { MacroLoad } from '../../../src/main/lantern-macro-load';
import areasPayload from '../../fixtures/lantern-macro-areas-payload.json';

type MacroPayload = Omit<Extract<MacroLoad, { ok: true }>, 'ok'>;

const MIN_STRONG_EDGE = Math.min(...macroView.edges.filter((edge) => edge.strong).map((edge) => edge.count));

declare const __LANTERN_REAL_MAP__: import('../../../src/main/lantern').LanternMap | null;
declare const __LANTERN_REAL_FACTS__: Record<string, import('../../../src/shared/lantern-facts').LedgerRead>;

installTooltips();

const params = new URLSearchParams(location.search);
const fixtureName = (params.get('fixture') ?? 'overview') as GraphFixtureName | 'pr-review' | 'areas-pr' | 'macro-lab' | 'macro-lab-small' | 'macro-lab-large' | 'macro-sized' | 'real';
const isPrReview = fixtureName === 'pr-review';
const isAreasPr = fixtureName === 'areas-pr';
const isMacroLab = fixtureName === 'macro-lab';
const isMacroSized = fixtureName === 'macro-sized';
const sizeFixtures = { 'macro-lab-small': 'small', 'macro-lab-large': 'large' } as const;
const macroSize = fixtureName in sizeFixtures ? macroSizeDemo(sizeFixtures[fixtureName as keyof typeof sizeFixtures]) : null;
const sized = isMacroSized ? macroSized(Number(params.get('areas') ?? 4), Number(params.get('features') ?? 8)) : null;
const demoPrimitives: PrimitivesSection = {
  id: 'primitives',
  file: '.lantern/sections/primitives.section',
  type: PRIMITIVES_SECTION,
  platform: null,
  title: null,
  intro: null,
  groups: [],
  primitives: [{ id: 'calculateOrderTotal', text: 'Use for any order total, never add prices by hand', replaces: 'inline reduce over item prices', importance: 'normal', group: null, cites: [{ path: 'src/pricing/calculate-order-total.ts', symbol: 'calculateOrderTotal', mapped: true }] }],
  notPrimitives: [],
};
const demoAdr: LanternAdr = {
  slug: 'format-money-with-intl',
  file: '.lantern/adr/format-money-with-intl.adr',
  opened: '2026-12-10',
  status: 'accepted',
  supersededBy: null,
  features: [],
  cites: [{ path: 'src/checkout/order-summary.tsx', symbol: 'formatAmount', mapped: true }],
  title: 'Format money with Intl.NumberFormat',
  doing: 'Format every amount through Intl.NumberFormat with the order currency',
  why: 'toFixed drops the currency symbol and the locale separators',
  notDoing: 'A hand-written money formatter',
  revisit: 'A second currency needs custom rounding',
};
const withDecisions = {
  ...prReviewDemo,
  sections: [demoPrimitives],
  adrs: [demoAdr],
  prs: prReviewDemo.prs.map((one) => ({ ...one, primitives: [{ use: PRIMITIVE_USE.used, id: 'calculateOrderTotal' }], adrs: [{ action: ADR_ACTION.added, slug: 'format-money-with-intl' }] })),
};
const withFlow = params.get('flow') === 'rich' ? { ...withDecisions, prs: withDecisions.prs.map((one) => ({ ...one, flow: richFlow })) } : withDecisions;
const prReviewMap = params.get('guide') === 'demo' ? { ...withFlow, prs: withFlow.prs.map((one) => ({ ...one, guide: { ...demoGuide, crucial: [{ path: 'src/checkout/use-checkout.ts', why: 'The hook is where checkout takes its total and its currency from the shared pricing helper.' }] }, url: 'https://github.com/example/shop/pull/317' })) } : withFlow;
const isLocalLedger = params.get('ledger') === 'local';
const LOCAL_ID = compareId('main', 'feat/order-total');
const localReviewMap = { ...prReviewMap, prs: prReviewMap.prs.map((one) => ({ ...one, id: LOCAL_ID, source: 'local' as const, url: '', title: 'main → feat/order-total', branch: 'feat/order-total' })) };
const localLedger: LedgerRead = {
  present: true,
  ok: true,
  doc: {
    id: '', title: '', url: '', branch: 'feat/order-total', base: 'main', head: 'a'.repeat(40), purpose: 'Checkout adds up any list of prices.',
    facts: [{ id: 'total.items', change: '+', block: 'rules', reason: 'domain', decided: 'ticket', decidedGuess: false, scope: 'app', partial: false, say: 'The order total adds up every item price.', was: '', why: 'An order can hold any number of items.', gap: '', anchors: [{ role: 'code', path: 'src/pricing/calculate-order-total.ts', symbol: 'calculateOrderTotal' }] }],
  },
};
const chosen = fixtureName === 'real' ? (__LANTERN_REAL_MAP__ ?? graphFixtures.overview) : isPrReview ? (isLocalLedger ? localReviewMap : prReviewMap) : isAreasPr ? (params.get('guide') === 'demo' ? areasPrGuided : areasPrDemo) : isMacroLab ? macroLabDemo : sized ? sized.map : macroSize ? macroSize.map : graphFixtures[fixtureName as GraphFixtureName];
const fixture = params.get('sections') === 'demo' ? { ...chosen, sections: [STATES, RBAC] } : chosen;
const root = document.querySelector('#graph-harness');

if (!(root instanceof HTMLElement)) throw new Error('Graph harness root is missing');

if (params.get('styles') === 'sections') {
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = '../../../src/renderer/lantern-sections.css';
  document.head.append(sheet);
}

document.documentElement.dataset.graphDprMode = params.get('dprMode') ?? 'native';
if (isPrReview) document.title = 'Lantern — PR review demo';

function withoutPrimitive(map: LanternMap, id: string) {
  const theirs: PrimitivesSection[] = [];
  const sections = map.sections.map((sec) => {
    if (sec.type !== PRIMITIVES_SECTION || !sec.primitives.some((p) => p.id === id)) return sec;
    theirs.push({ ...sec, primitives: sec.primitives.filter((p) => p.id === id), notPrimitives: [] });
    return { ...sec, primitives: sec.primitives.filter((p) => p.id !== id) };
  });
  const entries = { sections: theirs, adrs: [], fallbackKeys: [], newer: true };
  return { map: { ...map, sections }, readPrOverlay: async (prId: string) => ({ prId, tip: 'branch', nodes: [], relations: [], missing: [], warnings: [], entries }) };
}

const absent = params.get('absent');
const behind = fixtureName === 'real' && absent && __LANTERN_REAL_MAP__ ? withoutPrimitive(__LANTERN_REAL_MAP__, absent) : null;
if (behind) Object.assign(fixture, behind.map);
async function bootstrap() {
  document.documentElement.dataset.graphStartedAt = String(performance.now());
  mountLanternView(root as HTMLElement, fixture, {
    ...(params.get('pr') || isPrReview ? { pr: params.get('pr') || (isLocalLedger ? LOCAL_ID : PR_ID) } : isAreasPr ? { pr: AREAS_PR_ID } : isMacroLab ? { pr: MACRO_LAB_PR_ID } : isMacroSized ? { pr: MACRO_SIZED_PR_ID } : {}),
    platform: params.get('platform') ?? '',
    ...(params.get('now') ? { now: () => Date.parse(params.get('now') as string) } : {}),
    ...(params.get('project') ? { project: params.get('project') as string } : {}),
    ...(sized ? { readMacro: async () => ({ ok: true as const, ...sized.payload }) } : macroSize ? { readMacro: async () => ({ ok: true as const, ...macroSize.payload }) } : isMacroLab ? { readMacro: async () => ({ ok: true as const, ...macroLabPayload }) } : params.get('macro') === 'areas' ? { readMacro: async () => ({ ok: true as const, ...(areasPayload as unknown as MacroPayload) }) } : params.get('macro') ? { readMacro: async () => ({ ok: true as const, view: macroView as MacroView, texts: featureTexts.text, blockByPath: {}, systemsByPath: {}, minStrongEdge: MIN_STRONG_EDGE }) } : {}),
    ...(behind ? { readPrOverlay: behind.readPrOverlay, readPrFile: readDemoPrFile } : {}),
    ...(isPrReview ? { readFile: readDemoFile, readPrFile: readDemoPrFile, readPrDiff: readDemoPrDiff, readPrOverlay: readDemoPrOverlay } : {}),
    ...(fixtureName === 'real' ? { readPrFacts: async (id: string) => __LANTERN_REAL_FACTS__[id] ?? { present: false as const } } : {}),
    ...(isLocalLedger ? { readPrFacts: async () => localLedger } : {}),
    ...(isAreasPr || isMacroLab || isMacroSized ? { readFile: readAreasFile, readPrFile: readAreasPrFile, readPrDiff: readAreasPrDiff } : {}),
  });
  if (isPrReview) {
    root?.querySelector<HTMLButtonElement>('[data-pr-go="src/checkout/order-summary.tsx"]')?.click();
    root?.querySelector<HTMLButtonElement>('.lt-review [data-review-mode="diff"]')?.click();
  }
  if (params.get('guide')) document.documentElement.dataset.graphSettled = 'true';
}

void bootstrap();
