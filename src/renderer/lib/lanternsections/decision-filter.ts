import { msg, msgCount } from '@shared/lang/messages';
import { ADR_KIND, PRIMITIVE_IMPORTANCE, PRIMITIVE_KIND } from '@shared/lantern-kinds';
import type { DecisionKind, PrimitiveImportance } from '@shared/lantern-kinds';
import { SEPARATOR } from './common';
import type { DecisionEntry } from './decision-entry';

const KIND_ALL = 'all';
const IMPORTANCE_ANY = 'any';
const CLEAR = { kind: 'kind', importance: 'importance' } as const;

type KindFilter = DecisionKind | typeof KIND_ALL;
type ImportanceFilter = PrimitiveImportance | typeof IMPORTANCE_ANY;
type ClearTarget = (typeof CLEAR)[keyof typeof CLEAR];

interface DecisionFilter {
  query: string;
  kind: KindFilter;
  importance: ImportanceFilter;
}

const KIND_ORDER: DecisionKind[] = [ADR_KIND, PRIMITIVE_KIND.prim, PRIMITIVE_KIND.notprim];
const KIND_CHOICES: KindFilter[] = [KIND_ALL, ...KIND_ORDER];
const IMPORTANCE_ORDER: PrimitiveImportance[] = [PRIMITIVE_IMPORTANCE.core, PRIMITIVE_IMPORTANCE.normal, PRIMITIVE_IMPORTANCE.niche];
const IMPORTANCE_CHOICES: ImportanceFilter[] = [IMPORTANCE_ANY, ...IMPORTANCE_ORDER];
const WITHOUT_IMPORTANCE: KindFilter[] = [ADR_KIND, PRIMITIVE_KIND.notprim];

const KIND_LABEL: Record<KindFilter, () => string> = {
  [KIND_ALL]: () => msg('decisions.kindAll'),
  [ADR_KIND]: () => msg('decisions.kindAdr'),
  [PRIMITIVE_KIND.prim]: () => msg('decisions.kindPrim'),
  [PRIMITIVE_KIND.notprim]: () => msg('decisions.kindNotprim'),
};

const IMPORTANCE_LABEL: Record<ImportanceFilter, () => string> = {
  [IMPORTANCE_ANY]: () => msg('decisions.importanceAny'),
  [PRIMITIVE_IMPORTANCE.core]: () => msg('decisions.importanceCore'),
  [PRIMITIVE_IMPORTANCE.normal]: () => msg('decisions.importanceNormal'),
  [PRIMITIVE_IMPORTANCE.niche]: () => msg('decisions.importanceNiche'),
};

function haystackOf(entry: DecisionEntry) {
  return [entry.id, entry.path, entry.text, entry.groupLabel, ...entry.features, ...entry.cites.map((c) => `${c.path}${c.symbol ? `#${c.symbol}` : ''}`)].join('\n').toLocaleLowerCase();
}

function matchesQuery(entry: DecisionEntry, query: string) {
  const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const haystack = haystackOf(entry);
  return terms.every((term) => haystack.includes(term));
}

const kindsIn = (entries: DecisionEntry[]) => KIND_ORDER.filter((kind) => entries.some((e) => e.kind === kind));

function levelsIn(entries: DecisionEntry[]) {
  const primitives = entries.filter((e) => e.kind === PRIMITIVE_KIND.prim);
  const leveled = primitives.some((e) => e.importance !== PRIMITIVE_IMPORTANCE.normal);
  return leveled ? IMPORTANCE_ORDER.filter((level) => primitives.some((e) => e.importance === level)) : [];
}

function reconcile(filter: DecisionFilter, entries: DecisionEntry[]): DecisionFilter {
  const kinds = kindsIn(entries);
  const kind = kinds.length > 1 && kinds.includes(filter.kind as DecisionKind) ? filter.kind : KIND_ALL;
  const known = filter.importance !== IMPORTANCE_ANY && levelsIn(entries).includes(filter.importance);
  const importance = known && !WITHOUT_IMPORTANCE.includes(kind) ? filter.importance : IMPORTANCE_ANY;
  return { query: filter.query, kind, importance };
}

function importanceOk(entry: DecisionEntry, importance: ImportanceFilter) {
  return importance === IMPORTANCE_ANY || (entry.kind === PRIMITIVE_KIND.prim && entry.importance === importance);
}

function kindOk(entry: DecisionEntry, kind: KindFilter) {
  return kind === KIND_ALL || entry.kind === kind;
}

const passes = (entry: DecisionEntry, filter: DecisionFilter) => matchesQuery(entry, filter.query) && kindOk(entry, filter.kind) && importanceOk(entry, filter.importance);

function countsOf(entries: DecisionEntry[], filter: DecisionFilter) {
  const matching = entries.filter((e) => matchesQuery(e, filter.query));
  const kinds = new Map<KindFilter, number>(KIND_CHOICES.map((kind) => [kind, matching.filter((e) => importanceOk(e, filter.importance) && kindOk(e, kind)).length]));
  const levels = new Map<ImportanceFilter, number>(IMPORTANCE_CHOICES.map((level) => [level, matching.filter((e) => kindOk(e, filter.kind) && importanceOk(e, level)).length]));
  return { kinds, levels, shown: entries.filter((e) => passes(e, filter)).length, matchingQuery: matching.length };
}

function filterLabel(filter: DecisionFilter) {
  return [filter.kind === KIND_ALL ? '' : KIND_LABEL[filter.kind](), filter.importance === IMPORTANCE_ANY ? '' : IMPORTANCE_LABEL[filter.importance]()].filter(Boolean).join(SEPARATOR);
}

function emptyFor(filter: DecisionFilter, matchingQuery: number) {
  const query = filter.query.trim();
  if (matchingQuery === 0) return { title: msg('decisions.empty', { query }), hint: msg('decisions.emptyHint'), clear: [] as ClearTarget[] };
  const scope = filterLabel(filter);
  const clear: ClearTarget[] = [];
  if (filter.importance !== IMPORTANCE_ANY) clear.push(CLEAR.importance);
  if (filter.kind !== KIND_ALL) clear.push(CLEAR.kind);
  return {
    title: query ? msg('decisions.emptyInFilter', { filter: scope, query }) : msg('decisions.emptyInFilterOnly', { filter: scope }),
    hint: msgCount('decisions.emptyElsewhere', matchingQuery),
    clear,
  };
}

function cleared(filter: DecisionFilter, target: ClearTarget): DecisionFilter {
  return target === CLEAR.kind ? { ...filter, kind: KIND_ALL } : { ...filter, importance: IMPORTANCE_ANY };
}

export { CLEAR, IMPORTANCE_ANY, IMPORTANCE_LABEL, IMPORTANCE_ORDER, KIND_ALL, KIND_LABEL, KIND_ORDER, WITHOUT_IMPORTANCE, cleared, countsOf, emptyFor, kindsIn, levelsIn, matchesQuery, passes, reconcile };
export type { ClearTarget, DecisionFilter, ImportanceFilter, KindFilter };
