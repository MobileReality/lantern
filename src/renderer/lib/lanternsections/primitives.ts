import type { LanternMap, NotPrimitiveEntry, PrimitiveEntry, PrimitiveGroup, PrimitivesSection } from '@main/lantern';
import { msg } from '@shared/lang/messages';
import { PRIMITIVE_IMPORTANCE, PRIMITIVE_KIND, PRIMITIVES_SECTION } from '@shared/lantern-kinds';
import { textHtml } from '../lanternctx';
import { coverageMeta, coversHtml, detailRow, entryHtml } from './common';
import type { CiteCtx } from './common';
import type { DecisionEntry } from './decision-entry';

function plainFiles(entry: PrimitiveEntry | NotPrimitiveEntry) {
  return entry.cites.map((c) => (c.symbol ? `${c.path}#${c.symbol}` : c.path));
}

function copyBody(entry: PrimitiveEntry | NotPrimitiveEntry, replaces: string) {
  const lines = [`${'replaces' in entry ? msg('decisions.whenToUse') : msg('decisions.whyNotPrimitive')}: ${entry.text}`];
  if (replaces) lines.push(`${msg('decisions.replaces')}: ${replaces}`);
  const files = plainFiles(entry);
  if (files.length) lines.push(`${msg('decisions.files')}: ${files.join(', ')}`);
  return lines.join('\n');
}

function scopedSections(data: LanternMap, platform: string) {
  return data.sections.filter((s): s is PrimitivesSection => s.type === PRIMITIVES_SECTION && (!platform || !s.platform || s.platform === platform));
}

function mergeGroups(sections: PrimitivesSection[]): PrimitiveGroup[] {
  const merged = new Map<string, PrimitiveGroup>();
  for (const group of sections.flatMap((s) => s.groups)) if (!merged.has(group.id)) merged.set(group.id, group);
  return [...merged.values()];
}

function primitiveGroups(data: LanternMap, platform: string) {
  return mergeGroups(scopedSections(data, platform));
}

function entryOf(data: LanternMap, sec: PrimitivesSection, entry: PrimitiveEntry | NotPrimitiveEntry, labels: Map<string, string>, ctx: CiteCtx): DecisionEntry {
  const primitive = 'replaces' in entry;
  const kind = primitive ? PRIMITIVE_KIND.prim : PRIMITIVE_KIND.notprim;
  const textKey = `section ${sec.id} ${kind} ${entry.id}`;
  const replaces = primitive ? entry.replaces : '';
  const importance = primitive ? entry.importance : null;
  const group = entry.group && labels.has(entry.group) ? entry.group : null;
  const groupLabel = group ? (labels.get(group) ?? '') : '';
  const key = `${kind}:${sec.id}:${entry.id}`;
  const detail =
    detailRow(primitive ? msg('decisions.whenToUse') : msg('decisions.whyNot'), textHtml(data, textKey, entry.text)) +
    detailRow(msg('decisions.replaces'), replaces ? textHtml(data, `${textKey} replaces`, replaces) : '') +
    detailRow(msg('decisions.group'), groupLabel) +
    coversHtml(ctx, entry.cites, []);
  const render = (withGroup: boolean) =>
    entryHtml({
      key,
      kind,
      id: entry.id,
      badges: '',
      line: textHtml(data, textKey, entry.text),
      tip: entry.text,
      meta: coverageMeta(entry.cites.length, 0),
      detail,
      importance: importance === PRIMITIVE_IMPORTANCE.normal ? null : importance,
      where: withGroup ? groupLabel : '',
      from: ctx.from,
      dropped: ctx.dropped,
    });
  return { key, kind, id: entry.id, path: sec.file, features: [], cites: entry.cites, line: entry.text, text: copyBody(entry, replaces), importance, group, groupLabel, from: ctx.from, render };
}

function primitiveEntries(data: LanternMap, platform: string, ctx: CiteCtx): DecisionEntry[] {
  const sections = scopedSections(data, platform);
  const labels = new Map(mergeGroups(sections).map((g) => [g.id, g.label]));
  return sections.flatMap((sec) => [...sec.primitives, ...sec.notPrimitives].map((entry) => entryOf(data, sec, entry, labels, ctx)));
}

export { primitiveEntries, primitiveGroups, scopedSections };
