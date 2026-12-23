import type { MacroLoad } from '../../main/lantern-macro-load';
import type { LanternMap } from '../../main/lantern';
import { flowAsideHtml, flowSegment } from './lanternflow';
import type { FlowBar } from './lanternflow';
import { ledgerSegment } from './lanternledgerhost';
import type { LedgerBar } from './lanternledgerhost';
import { FOUNDATION_KEY, blockKey, macroAvailable } from './lanternmacro';
import type { MacroGraph } from './lanternmacro';
import { crumbsHtml } from './lanternmacrocrumbs';
import { foundationNear, foundationUsesNear } from './lanternmacrofoundation';
import { reconcileArea, sceneGraph } from './lanternmacrolevels';
import { areasSignature } from './lanternmacroareas';
import { layoutMacro } from './lanternmacrolayout';
import type { MacroLayout } from './lanternmacrolayout';
import { hasFoundation, realCards, systemLinksFor, withoutFoundation } from './lanternmacrorest';
import { besideFlowHtml, prMarkingHtml, viewSwitchHtml } from './lanterntoolbar';
import type { ViewSegment } from './lanterntoolbar';

const FILES_TITLE = 'One node per source file';
const MACRO_TITLE = 'One block per feature, with the relations between blocks counted';
const MACRO_AREAS_TITLE = 'The areas of the product, with the relations between them counted. Open one to see its features';

type ReadMacro = () => Promise<MacroLoad>;
type MacroLoaded = Extract<MacroLoad, { ok: true }>;

interface MacroFrame {
  shape: MacroLayout | null;
  rest: MacroLayout | null;
  loaded: Pick<MacroLoaded, 'view' | 'blockByPath' | 'areas'> | null;
  minStrongEdge: number;
  loading: boolean;
  error: string;
  warning: string;
  hint: boolean;
  payload: MacroLoaded | null;
}

interface BarOptions {
  files: number;
  marking: { pr: string; on: boolean } | null;
  flow?: FlowBar | null;
  ledger?: LedgerBar | null;
  besideFlow?: { on: boolean } | null;
  uid?: string;
}

interface MacroMode {
  available(data: LanternMap): boolean;
  isOn(): boolean;
  hasFoundation(): boolean;
  setFoundationHidden(hidden: boolean): boolean;
  set(on: boolean): void;
  load(): void;
  invalidate(): void;
  select(key: string | null): void;
  enter(key: string): boolean;
  leave(): string | null;
  selected(): string | null;
  near(): Set<string>;
  nearWeak(): Set<string>;
  frame(): MacroFrame;
  barHtml(source: LanternMap, options: BarOptions): string;
}

function failure(error: unknown): MacroLoad {
  return { ok: false, error: error instanceof Error ? error.message : String(error) };
}

function createMacroMode(read: ReadMacro | undefined, redraw: () => void): MacroMode {
  const available = (data: LanternMap) => !!read && macroAvailable(data);
  let on = false;
  let stale = true;
  let loading = false;
  let graph: MacroGraph | null = null;
  let rest: MacroLayout | null = null;
  let shape: MacroLayout | null = null;
  let shownLinks = '';
  let loaded: MacroFrame['loaded'] = null;
  let payload: MacroLoaded | null = null;
  let topCards = 0;
  let minStrongEdge = 0;
  let error = '';
  let warning = '';
  let hint = false;
  let selected: string | null = null;
  let areaId: string | null = null;
  let areasSeen = '';
  let ticket = 0;
  let foundationHidden = false;
  let foundationPresent = false;

  function rebuild() {
    const full = payload ? sceneGraph(payload, areaId) : null;
    foundationPresent = !!full && hasFoundation(full);
    graph = full && foundationHidden ? withoutFoundation(full) : full;
    rest = graph ? layoutMacro(graph) : null;
    shape = rest;
    shownLinks = '';
  }

  async function fetchNow() {
    if (!read) return;
    const mine = ++ticket;
    loading = true;
    const result = await read().catch(failure);
    if (mine !== ticket) return;
    loading = false;
    stale = false;
    payload = result.ok ? result : null;
    topCards = payload ? realCards(sceneGraph(payload, null).blocks).length : 0;
    if (result.ok) {
      const seen = areasSignature(result.areas ?? null);
      areaId = seen === areasSeen ? reconcileArea(areaId, result.areas) : null;
      areasSeen = seen;
    }
    rebuild();
    loaded = result.ok ? { view: result.view, blockByPath: result.blockByPath, areas: result.areas } : null;
    minStrongEdge = result.ok ? result.minStrongEdge : 0;
    error = result.ok ? '' : result.error;
    warning = result.ok ? (result.areasWarning ?? '') : '';
    hint = result.ok && result.areasHint === true;
    if (selected && !isKnown(selected)) selected = null;
    showLinksOfSelection();
    redraw();
  }

  function isKnown(key: string) {
    if (!graph || !rest) return false;
    if (key === FOUNDATION_KEY) return graph.blocks.some((block) => block.kind === 'core');
    return rest.layout.pos.has(key) || graph.systems.some((system) => system.key === key);
  }

  function showLinksOfSelection() {
    if (!graph) return;
    const links = systemLinksFor(graph, selected);
    const signature = [...links].sort().join(',');
    if (signature === shownLinks) return;
    shownLinks = signature;
    shape = links.size ? layoutMacro(graph, links) : rest;
  }

  function nearKeys() {
    const near = new Set<string>();
    if (!selected || !shape) return near;
    near.add(selected);
    for (const key of foundationNear(shape.graph, selected)) near.add(key);
    const core = new Set(shape.graph.blocks.filter((block) => block.kind === 'core').map((block) => block.key));
    const picked = (key: string) => key === selected || (selected === FOUNDATION_KEY && core.has(key));
    if (selected === FOUNDATION_KEY) for (const key of core) near.add(key);
    for (const edge of shape.graph.edges) {
      if (picked(edge.fromKey)) near.add(edge.toKey);
      if (picked(edge.toKey)) near.add(edge.fromKey);
    }
    for (const link of shape.links) {
      if (link.link.blockKey === selected) near.add(link.system.key);
      if (link.system.key === selected) near.add(link.link.blockKey);
    }
    return near;
  }

  return {
    available,
    isOn: () => on,
    hasFoundation: () => on && foundationPresent,
    setFoundationHidden(hidden) {
      if (hidden === foundationHidden) return false;
      foundationHidden = hidden;
      rebuild();
      if (selected && !isKnown(selected)) selected = null;
      showLinksOfSelection();
      return true;
    },
    set(next) {
      on = next;
      if (next && stale && !loading) void fetchNow();
    },
    load() {
      if (stale && !loading) void fetchNow();
    },
    invalidate() {
      stale = true;
      ticket += 1;
      loading = false;
      if (on) void fetchNow();
    },
    select: (key) => {
      selected = key;
      showLinksOfSelection();
    },
    enter(key) {
      const drawn = graph?.blocks.find((block) => block.key === key);
      const opens = drawn ? drawn.opens : Object.keys(payload?.areas?.details ?? {}).find((id) => blockKey(id) === key);
      if (!opens || !payload?.areas || !Object.hasOwn(payload.areas.details, opens)) return false;
      areaId = opens;
      selected = null;
      rebuild();
      return true;
    },
    leave() {
      const left = areaId;
      if (left === null) return null;
      areaId = null;
      selected = null;
      rebuild();
      return left;
    },
    selected: () => selected,
    near: nearKeys,
    nearWeak() {
      const strong = nearKeys();
      return new Set([...(shape ? foundationUsesNear(shape.graph, selected) : [])].filter((key) => !strong.has(key)));
    },
    frame: () => ({ shape, rest, loaded, minStrongEdge, loading, error, warning, hint, payload }),
    barHtml(source, { files, marking, flow = null, ledger = null, besideFlow = null, uid = '' }) {
      if (!available(source) && !flow && !ledger) return '';
      const segments: ViewSegment[] = [{ view: 'files', label: 'Files', count: files, on: !on && !flow?.on && !ledger?.on, tip: FILES_TITLE }];
      if (available(source)) segments.push({ view: 'macro', label: 'Macro', on, tip: graph && graph.level !== 'flat' ? MACRO_AREAS_TITLE : MACRO_TITLE, ...(rest ? { count: topCards } : {}) });
      if (flow) segments.push(flowSegment(flow, uid));
      if (ledger) segments.push({ ...ledgerSegment(ledger), ...(ledger.on && besideFlow ? { after: besideFlowHtml(besideFlow.on, ledger.local) } : {}) });
      const prContext = on && marking ? prMarkingHtml(marking.pr, marking.on) : '';
      const crumbs = on && graph ? crumbsHtml(graph) : '';
      return `${viewSwitchHtml(segments, flow ? flowAsideHtml(flow, uid) : '')}${prContext}${crumbs}`;
    },
  };
}

export { createMacroMode };
export type { MacroFrame, MacroMode, ReadMacro };
