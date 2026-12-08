import { isIntentId } from '../../../shared/lang/fix-requests';
import type { IntentId } from '../../../shared/lang/fix-requests';

const LEDGER_PATH = 'Ledger';
const FACT_PLACE_KINDS = ['fact', 'diff', 'drawer'] as const;

type FixPlace =
  | { kind: 'group'; grouping: 'block' | 'where'; group: string; label: string }
  | { kind: 'fact'; fact: string; say: string }
  | { kind: 'diff'; fact: string; say: string }
  | { kind: 'drawer'; fact: string; say: string };

type SlotPlace = Extract<FixPlace, { kind: 'group' | 'fact' }>;
type LinePlace = Extract<FixPlace, { kind: 'diff' | 'drawer' }>;

interface FixItem {
  id: string;
  path: string;
  start?: number;
  end?: number;
  code?: string;
  preset?: string;
  intent?: IntentId;
  place?: FixPlace;
  comment: string;
}

type FixDraft = Omit<FixItem, 'id'>;
type FixPatch = Partial<Omit<FixItem, 'id'>>;

function hasRange(item: Pick<FixItem, 'start' | 'end'>): item is { start: number; end: number } {
  return item.start !== undefined && item.end !== undefined;
}

function isLine(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

function normalizeRange(start: number, end: number) {
  return start <= end ? { start, end } : { start: end, end: start };
}

function isNonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isFactPlaceKind(value: unknown): value is (typeof FACT_PLACE_KINDS)[number] {
  return FACT_PLACE_KINDS.some((kind) => kind === value);
}

function parsePlace(raw: unknown): FixPlace | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (value.kind === 'group') {
    const grouping = value.grouping === 'block' || value.grouping === 'where' ? value.grouping : null;
    return grouping && isNonEmpty(value.group) && isNonEmpty(value.label) ? { kind: 'group', grouping, group: value.group, label: value.label } : null;
  }
  if (!isFactPlaceKind(value.kind) || !isNonEmpty(value.fact) || typeof value.say !== 'string') return null;
  return { kind: value.kind, fact: value.fact, say: value.say };
}

function isLinePlace(place: FixPlace | undefined): place is LinePlace {
  return place?.kind === 'diff' || place?.kind === 'drawer';
}

function isLedgerOnly(item: Pick<FixItem, 'place'>) {
  return item.place?.kind === 'group' || item.place?.kind === 'fact';
}

function parseItem(raw: unknown): FixItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.id !== 'string' || !value.id || typeof value.path !== 'string' || !value.path || typeof value.comment !== 'string') return null;
  const item: FixItem = { id: value.id, path: value.path, comment: value.comment };
  if (isLine(value.start) && isLine(value.end)) Object.assign(item, normalizeRange(value.start, value.end));
  if (typeof value.code === 'string' && hasRange(item)) item.code = value.code;
  if (typeof value.preset === 'string' && value.preset) item.preset = value.preset;
  if (isIntentId(value.intent)) item.intent = value.intent;
  const place = parsePlace(value.place);
  if (place) item.place = place;
  return item;
}

function parseItems(raw: string | null): FixItem[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    const items: FixItem[] = [];
    for (const each of value) {
      const item = parseItem(each);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
    return items;
  } catch {
    return [];
  }
}

export { LEDGER_PATH, hasRange, isLedgerOnly, isLinePlace, normalizeRange, parseItems };
export type { FixDraft, FixItem, FixPatch, FixPlace, LinePlace, SlotPlace };
