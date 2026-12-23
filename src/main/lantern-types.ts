import type { LanternBrokenPlan } from '../shared/lantern-plan-fix';
import type { AdrAction, LanternAdrStatus, PRIMITIVES_SECTION, PrimitiveImportance, PrimitiveUse } from '@shared/lantern-kinds';
import type { LanternPlanView } from './lantern-plan-view-types';

type Arrow = '>' | '<' | '=' | '@';
type Freshness = 'fresh' | 'gone';
type PlatformKind = 'web' | 'backend' | 'mobile' | 'desktop' | 'infra' | 'other';

interface LanternRelation {
  from: string;
  arrow: Arrow;
  to: string | null;
  ext: string | null;
  symbol: string | null;
  label: string;
}

interface LanternNode {
  path: string;
  dir: string;
  marker: string;
  owner: string | null;
  role: string;
  hash: string;
  purpose: string;
  freshness: Freshness;
  feature: string | null;
  seeAlso: string[];
  seeAlsoNote: string;
  gotcha: string | null;
  platform: string | null;
  prNew?: true;
  planNew?: true;
}

interface LanternFeature {
  id: string;
  description: string;
}

interface LanternPlatform {
  id: string;
  kind: PlatformKind | 'shared';
  label: string;
  count: number;
}

interface LanternLanguage {
  primary: string;
  code: string;
  available: string[];
  fallbackCount: number;
  fallbackKeys: string[];
}

interface LanternCite {
  path: string;
  symbol: string | null;
  mapped: boolean;
}

interface SectionBase {
  id: string;
  file: string;
  platform: string | null;
  title: string | null;
  intro: string | null;
}

interface RbacEntry {
  id: string;
  text: string;
  cites: LanternCite[];
}

interface RbacCell {
  role: string;
  resource: string;
  access: 'allow' | 'deny' | 'cond';
  text: string;
  cites: LanternCite[];
}

interface RbacSection extends SectionBase {
  type: 'rbac';
  roles: RbacEntry[];
  resources: RbacEntry[];
  cells: RbacCell[];
  sources: RbacEntry[];
  guards: RbacEntry[];
}

interface StateDef {
  id: string;
  text: string;
  initial: boolean;
  terminal: boolean;
  cites: LanternCite[];
}

interface StateTransition {
  from: string;
  to: string;
  text: string;
  cites: LanternCite[];
}

interface StateMachine {
  id: string;
  text: string;
  cites: LanternCite[];
  states: StateDef[];
  transitions: StateTransition[];
}

interface StatesSection extends SectionBase {
  type: 'states';
  machines: StateMachine[];
}

type DbOrigin = 'declared' | 'inferred';

interface DbField {
  name: string;
  type: string;
  origin: DbOrigin;
  text: string;
  cites: LanternCite[];
}

interface DbRelation {
  field: string;
  kind: 'ref' | 'fk' | 'embed';
  target: string;
  text: string;
  cites: LanternCite[];
}

interface DbEntity {
  id: string;
  kind: 'table' | 'collection' | 'view' | 'document' | 'other';
  origin: DbOrigin;
  text: string;
  cites: LanternCite[];
  owners: LanternCite[];
  fields: DbField[];
  relations: DbRelation[];
}

interface DbSection extends SectionBase {
  type: 'db';
  entities: DbEntity[];
}

interface FactItem {
  id: string;
  text: string;
  note: string;
  cites: LanternCite[];
}

interface FactsSection extends SectionBase {
  type: 'facts';
  items: FactItem[];
}

interface PrimitiveGroup {
  id: string;
  label: string;
}

interface PrimitiveEntry {
  id: string;
  text: string;
  replaces: string;
  importance: PrimitiveImportance;
  group: string | null;
  cites: LanternCite[];
}

interface NotPrimitiveEntry {
  id: string;
  text: string;
  group: string | null;
  cites: LanternCite[];
}

interface PrimitivesSection extends SectionBase {
  type: typeof PRIMITIVES_SECTION;
  groups: PrimitiveGroup[];
  primitives: PrimitiveEntry[];
  notPrimitives: NotPrimitiveEntry[];
}

type LanternSection = RbacSection | StatesSection | DbSection | FactsSection | PrimitivesSection;

interface LanternAdr {
  slug: string;
  file: string;
  opened: string;
  status: LanternAdrStatus;
  supersededBy: string | null;
  features: string[];
  cites: LanternCite[];
  title: string;
  doing: string;
  why: string;
  notDoing: string;
  revisit: string;
}

type LanternPrFileKind = 'added' | 'modified' | 'removed';
type LanternPrState = 'open' | 'merged' | 'closed' | 'declined';

interface LanternPrFile {
  path: string;
  kind: LanternPrFileKind;
  mapped: boolean;
  reason?: string;
}

type LanternFlowKind = 'actor' | 'action' | 'subject' | 'interaction' | 'consequence';

type LanternFlowStep = ({ kind: Exclude<LanternFlowKind, 'consequence'>; text: string } | { kind: 'consequence'; old: string; new: string }) & { files?: string[] };

interface LanternFlowStory {
  title: string;
  steps: LanternFlowStep[];
  below: LanternFlowStep[];
}

interface LanternGuideHunk {
  path: string;
  side?: 'old' | 'new';
  start?: number;
  end?: number;
}

interface LanternGuideRisk {
  level: 'low' | 'medium' | 'high';
  why: string;
}

interface LanternGuideCrucial {
  path: string;
  why: string;
}

interface LanternGuideStep {
  title: string;
  why: string;
  careful: boolean;
  hunks: LanternGuideHunk[];
}

interface LanternGuide {
  summary: string;
  risk: LanternGuideRisk;
  crucial?: LanternGuideCrucial[];
  steps: LanternGuideStep[];
}

type LanternPrDescriptionSection = 'what' | 'before' | 'after' | 'verified';
type LanternPrDescription = Partial<Record<LanternPrDescriptionSection, string[]>>;

interface LanternPrPlanRef {
  slug: string;
  item: string;
}

interface LanternPrPrimitiveRef {
  use: PrimitiveUse;
  id: string;
}

interface LanternPrAdrRef {
  action: AdrAction;
  slug: string;
}

interface LanternPrPerson {
  name: string;
  avatar?: string;
}

interface LanternPrReviewer extends LanternPrPerson {
  approved: boolean;
  changes: boolean;
}

interface LanternPrInfo {
  from: 'host' | 'git';
  author?: LanternPrPerson;
  created?: string;
  updated?: string;
  comments?: number;
  tasks?: number;
  reviewers?: LanternPrReviewer[];
  draft?: boolean;
}

interface LanternPr {
  id: string;
  title: string;
  url: string;
  branch: string;
  base: string;
  opened: string;
  head: string;
  summary?: string;
  description?: LanternPrDescription;
  plans?: LanternPrPlanRef[];
  primitives?: LanternPrPrimitiveRef[];
  adrs?: LanternPrAdrRef[];
  files: LanternPrFile[];
  ordered?: boolean;
  flow?: LanternFlowStory[];
  flowError?: string;
  guide?: LanternGuide;
  guideError?: string;
  state: LanternPrState;
  tip?: string;
  revision?: string;
  hostBase?: string;
  mergedAt?: string;
  mergeFromRecord?: true;
  closedAt?: string;
  info?: LanternPrInfo;
  source: 'tree' | 'remote' | 'local';
}

interface LanternPrOverlay {
  prId: string;
  tip: string;
  nodes: LanternNode[];
  relations: LanternRelation[];
  missing: string[];
  warnings: string[];
  entries?: LanternPrEntries;
}

interface LanternPrEntries {
  sections: PrimitivesSection[];
  adrs: LanternAdr[];
  fallbackKeys: string[];
  newer: boolean;
}

interface LanternMap {
  exists: boolean;
  project: string;
  nodes: LanternNode[];
  relations: LanternRelation[];
  errors: string[];
  unmapped: string[];
  unmappedCount: number;
  total: number;
  features: LanternFeature[];
  platforms: LanternPlatform[];
  sections: LanternSection[];
  adrs: LanternAdr[];
  warnings: string[];
  language: LanternLanguage;
  prs: LanternPr[];
  plans: LanternPlanView[];
  brokenPlans: LanternBrokenPlan[];
  coveragePending?: boolean;
}

interface LanternCoverage {
  unmapped: string[];
  unmappedCount: number;
  total: number;
}

export type {
  Arrow,
  DbEntity,
  DbField,
  DbOrigin,
  DbRelation,
  DbSection,
  FactItem,
  FactsSection,
  Freshness,
  LanternAdr,
  LanternAdrStatus,
  LanternCite,
  LanternCoverage,
  LanternFeature,
  LanternFlowKind,
  LanternFlowStep,
  LanternFlowStory,
  LanternGuide,
  LanternGuideHunk,
  LanternGuideCrucial,
  LanternGuideRisk,
  LanternGuideStep,
  LanternLanguage,
  LanternMap,
  LanternNode,
  LanternPlanView,
  LanternPr,
  LanternPrDescription,
  LanternPrDescriptionSection,
  LanternPrEntries,
  LanternPrFile,
  LanternPrFileKind,
  LanternPrInfo,
  LanternPrOverlay,
  LanternPrPerson,
  LanternPrAdrRef,
  LanternPrPlanRef,
  LanternPrPrimitiveRef,
  LanternPrReviewer,
  LanternPrState,
  LanternPlatform,
  LanternRelation,
  LanternSection,
  NotPrimitiveEntry,
  PlatformKind,
  PrimitiveEntry,
  PrimitiveGroup,
  PrimitivesSection,
  RbacCell,
  RbacEntry,
  RbacSection,
  SectionBase,
  StateDef,
  StateMachine,
  StatesSection,
  StateTransition,
};
