import type { LanternMap, LanternPr, LanternPrEntries } from '../../main/lantern';
import { ADR_KIND, PRIMITIVE_KIND, PRIMITIVE_USE } from '@shared/lantern-kinds';
import { decisionsIn } from './lanternsections/registry';
import type { DecisionEntry } from './lanternsections/search';

function reviewEntries(data: LanternMap, pr: LanternPr, found: LanternPrEntries | undefined, canOpenCode: boolean): DecisionEntry[] {
  const mapped = new Set(data.nodes.map((n) => n.path));
  const disk = decisionsIn(data, '', mapped);
  if (!found) return disk;
  const theirs = decisionsIn({ ...data, sections: found.sections, adrs: found.adrs, language: { ...data.language, fallbackKeys: found.fallbackKeys } }, '', mapped, canOpenCode, { from: pr.id, dropped: !found.newer });
  const refs = [
    ...(pr.adrs ?? []).map((ref) => ({ kind: ADR_KIND, id: ref.slug, changed: true })),
    ...(pr.primitives ?? []).map((ref) => ({ kind: PRIMITIVE_KIND.prim, id: ref.id, changed: ref.use !== PRIMITIVE_USE.used })),
  ];
  const taken = refs.flatMap((ref) => {
    const same = (e: DecisionEntry) => e.kind === ref.kind && e.id === ref.id;
    const own = disk.find(same);
    return (!own || (ref.changed && found.newer) ? theirs.find(same) : undefined) ?? [];
  });
  return [...taken, ...disk.filter((e) => !taken.some((t) => t.kind === e.kind && t.id === e.id))];
}

export { reviewEntries };
