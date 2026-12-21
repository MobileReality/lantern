import type { PrimitiveGroup } from '@main/lantern';
import { msg } from '@shared/lang/messages';
import { ADR_KIND, PRIMITIVE_IMPORTANCE, PRIMITIVE_KIND } from '@shared/lantern-kinds';
import { esc } from '../lanternctx';
import type { DecisionEntry } from './decision-entry';

const BAND = { core: 'core', other: 'other', prim: PRIMITIVE_KIND.prim, adr: ADR_KIND, notprim: PRIMITIVE_KIND.notprim } as const;
const GROUP_BAND_PREFIX = 'g:';

interface Band {
  id: string;
  title: string;
  tip: string;
  entries: DecisionEntry[];
  withGroup: boolean;
}

const isNiche = (entry: DecisionEntry) => entry.importance === PRIMITIVE_IMPORTANCE.niche;
const nicheLast = (entries: DecisionEntry[]) => [...entries.filter((e) => !isNiche(e)), ...entries.filter(isNiche)];

function bandsOf(entries: DecisionEntry[], groups: PrimitiveGroup[]): Band[] {
  const primitives = entries.filter((e) => e.kind === PRIMITIVE_KIND.prim);
  const core = primitives.filter((e) => e.importance === PRIMITIVE_IMPORTANCE.core);
  const rest = primitives.filter((e) => e.importance !== PRIMITIVE_IMPORTANCE.core);
  const grouped = groups
    .map((g): Band => ({ id: `${GROUP_BAND_PREFIX}${g.id}`, title: g.label, tip: '', entries: nicheLast(rest.filter((e) => e.group === g.id)), withGroup: false }))
    .filter((b) => b.entries.length > 0);
  const ungrouped = nicheLast(rest.filter((e) => !e.group));
  const decisions: Band = { id: BAND.adr, title: msg('decisions.kindAdr'), tip: '', entries: entries.filter((e) => e.kind === ADR_KIND), withGroup: false };
  const notPrimitives: Band = { id: BAND.notprim, title: msg('decisions.kindNotprim'), tip: '', entries: entries.filter((e) => e.kind === PRIMITIVE_KIND.notprim), withGroup: true };
  const structured = core.length > 0 || grouped.length > 0;
  const remainder: Band = structured && grouped.length
    ? { id: BAND.other, title: msg('decisions.groupOther'), tip: '', entries: ungrouped, withGroup: false }
    : { id: BAND.prim, title: msg('decisions.kindPrim'), tip: '', entries: ungrouped, withGroup: false };
  if (!structured) return [decisions, { ...remainder, entries: nicheLast(primitives) }, notPrimitives].filter((b) => b.entries.length > 0);
  const coreBand: Band = { id: BAND.core, title: msg('decisions.groupCore'), tip: msg('decisions.importanceTip'), entries: core, withGroup: true };
  return [coreBand, ...grouped, remainder, decisions, notPrimitives].filter((b) => b.entries.length > 0);
}

function bandHtml(band: Band) {
  const items = band.entries.map((entry) => `<li data-dec-key="${esc(entry.key)}">${entry.render(band.withGroup)}</li>`).join('');
  const tip = band.tip ? ` data-tip="${esc(band.tip)}"` : '';
  return `<section class="dx-group" data-dec-group="${esc(band.id)}"><header class="dx-group-head"><h3${tip}>${esc(band.title)}</h3><span class="dx-group-count">${band.entries.length}</span></header><ul class="dx-list">${items}</ul></section>`;
}

export { BAND, bandHtml, bandsOf };
export type { Band };
