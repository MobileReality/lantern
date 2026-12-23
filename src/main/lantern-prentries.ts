import { ADR_DIR, PRIMITIVE_GROUP_KIND, PRIMITIVE_KIND, PRIMITIVES_SECTION, SECTIONS_DIR } from '@shared/lantern-kinds';
import { isEscaping } from './filecontent';
import { buildAdrs, readAdrs } from './lantern-adr';
import type { ParsedAdr } from './lantern-adr';
import { loadPlatformRules } from './lantern-platforms';
import { pathsAt, revisionTree, showAt, tablesAt } from './lantern-revision';
import type { TextTree } from './lantern-revision';
import { buildSections, readSections } from './lantern-sections';
import type { ParsedSection } from './lantern-sections';
import { LangStore, isLangCode, parseFeatures, readPrimaryLang } from './lantern-texts';
import type { LanternPr, LanternPrEntries, PrimitivesSection } from './lantern-types';

const FEATURES_FILE = '.lantern/features';

async function namedSections(tree: TextTree, ids: Set<string>, warnings: string[]): Promise<ParsedSection[]> {
  if (!ids.size) return [];
  const named = (item: ParsedSection['items'][number]) => item.kind === PRIMITIVE_KIND.prim && ids.has(item.args.id);
  return (await readSections(tree, warnings))
    .filter((section) => section.type === PRIMITIVES_SECTION && section.items.some(named))
    .map((section) => ({ ...section, items: section.items.filter((item) => item.kind === PRIMITIVE_GROUP_KIND || named(item)) }));
}

async function featureIdsAt(root: string, revision: string, adrs: ParsedAdr[], warnings: string[]) {
  if (!adrs.some((adr) => adr.features.length)) return new Set<string>();
  return new Set(parseFeatures((await showAt(root, revision, FEATURES_FILE)) ?? '', warnings).keys());
}

interface PrEntryRevisions {
  entries: string;
  files: string;
}

async function loadPrEntries(root: string, pr: LanternPr, { entries: revision, files: fileRevision }: PrEntryRevisions, lang: string | undefined, warnings: string[]): Promise<Omit<LanternPrEntries, 'newer'>> {
  const ids = new Set((pr.primitives ?? []).map((ref) => ref.id));
  const slugs = new Set((pr.adrs ?? []).map((ref) => ref.slug));
  const tree = await revisionTree(root, revision, [...(ids.size ? [SECTIONS_DIR] : []), ...(slugs.size ? [ADR_DIR] : [])]);
  const sections = await namedSections(tree, ids, warnings);
  const read = slugs.size ? await readAdrs(tree, warnings, (slug) => slugs.has(slug)) : { adrs: [], slugs: [] };

  const primary = await readPrimaryLang(root);
  const code = isLangCode(lang) ? lang : primary;
  const files = [...sections.map((s) => `sections/${s.id}.json`), ...read.adrs.map((a) => `adr/${a.slug}.json`)];
  const primaryTables = await tablesAt(root, revision, primary, files, warnings);
  const codeTables = code === primary ? primaryTables : await tablesAt(root, revision, code, files, warnings);
  const store = LangStore.of(primary, code, primaryTables, codeTables);

  const cited = [...sections.flatMap((s) => s.items.flatMap((i) => i.cites)), ...read.adrs.flatMap((a) => a.cites)];
  const present = new Set(fileRevision ? await pathsAt(root, fileRevision, [...new Set(cited.map((c) => c.path))].filter((rel) => !isEscaping(rel))) : []);
  const rules = await loadPlatformRules(root, warnings);
  const built = buildSections(sections, store, present, rules.length >= 2 ? rules.map((r) => r.id) : null, warnings);
  const adrs = buildAdrs(read.adrs, new Set(read.slugs), store, present, await featureIdsAt(root, revision, read.adrs, warnings), warnings);
  return { sections: built as PrimitivesSection[], adrs, fallbackKeys: store.summary().fallbackKeys };
}

export { loadPrEntries };
