import path from 'node:path';
import { ADR_DIR, ADR_SLUG, ADR_STATUS, ADR_STATUSES } from '@shared/lantern-kinds';
import type { LanternAdrStatus } from '@shared/lantern-kinds';
import { mapInBatches } from './lantern-batch';
import type { TextTree } from './lantern-revision';
import { parseCite } from './lantern-sections';
import type { LangStore } from './lantern-texts';
import type { LanternAdr, LanternCite } from './lantern-types';

const ADR_HEADER = 'lantern-adr 1';
const ADR_EXT = '.adr';
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

interface ParsedAdr {
  slug: string;
  file: string;
  opened: string;
  status: LanternAdrStatus;
  supersededBy: string | null;
  features: { id: string; where: string }[];
  cites: { token: string; path: string; symbol: string | null; where: string }[];
}

function isRealDate(value: string) {
  const match = DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function parseStatus(rest: string[], where: string, problems: string[]): { status: LanternAdrStatus; supersededBy: string | null } | null {
  const [status, target, ...extra] = rest;
  if (!(ADR_STATUSES as readonly string[]).includes(status)) {
    problems.push(`${where}: status "${status ?? ''}" must be one of ${ADR_STATUSES.join(', ')}`);
    return null;
  }
  if (status === ADR_STATUS.superseded) {
    if (!target || extra.length) problems.push(`${where}: "#status superseded" takes the slug of the ADR that replaces it`);
    return { status: status as LanternAdrStatus, supersededBy: target ?? null };
  }
  if (target) problems.push(`${where}: only "superseded" takes a slug after the status`);
  return { status: status as LanternAdrStatus, supersededBy: null };
}

function parseAdr(text: string, file: string, warnings: string[]): ParsedAdr | null {
  const slug = path.basename(file, ADR_EXT);
  const problems: string[] = [];
  if (!ADR_SLUG.test(slug)) problems.push(`${file}: ADR name "${slug}" must be lowercase kebab-case with no number in front`);
  const features: ParsedAdr['features'] = [];
  const cites: ParsedAdr['cites'] = [];
  let opened: string | null = null;
  let status: { status: LanternAdrStatus; supersededBy: string | null } | null = null;
  let sawHeader = false;
  let sawTitle = false;
  let sawStatus = false;
  text.split(/\r?\n/).forEach((line, index) => {
    const where = `${file}:${index + 1}`;
    if (!line.trim()) return;
    if (!sawHeader) {
      if (line.trim() !== ADR_HEADER) problems.push(`${where}: first line must be "${ADR_HEADER}"`);
      sawHeader = true;
      return;
    }
    if (!sawTitle) {
      sawTitle = true;
      if (line.trim() !== `# ${slug}`) problems.push(`${where}: second line must be "# ${slug}", the file name`);
      return;
    }
    const [head, ...rest] = line.trim().split(/\s+/);
    if (head === '#opened') {
      if (opened) problems.push(`${where}: second #opened line`);
      else if (rest.length !== 1 || !isRealDate(rest[0])) problems.push(`${where}: "#opened" takes a date, YYYY-MM-DD`);
      else opened = rest[0];
    } else if (head === '#status') {
      if (sawStatus) problems.push(`${where}: second #status line`);
      sawStatus = true;
      status = parseStatus(rest, where, problems);
    } else if (head === 'feature') {
      if (rest.length !== 1) problems.push(`${where}: "feature" takes one feature id`);
      else features.push({ id: rest[0], where });
    } else if (head === 'file') {
      if (rest.length !== 1) problems.push(`${where}: "file" takes one <path[#symbol]>`);
      else cites.push({ ...parseCite(rest[0]), where });
    } else {
      problems.push(`${where}: "${head}" is not a line of an ADR (#opened, #status, feature, file)`);
    }
  });
  if (!sawHeader) problems.push(`${file}: empty ADR file`);
  else if (!sawTitle) problems.push(`${file}: no "# ${slug}" line`);
  if (sawHeader && !opened) problems.push(`${file}: no valid #opened line`);
  if (sawHeader && !status) problems.push(`${file}: no valid #status line`);
  if (problems.length || !opened || !status) {
    warnings.push(...problems.map((p) => `${p}; ADR skipped`));
    return null;
  }
  const resolved = status as { status: LanternAdrStatus; supersededBy: string | null };
  return { slug, file, opened, status: resolved.status, supersededBy: resolved.supersededBy, features, cites };
}

async function readAdrs(tree: TextTree, warnings: string[], wanted: (slug: string) => boolean = () => true) {
  let names: string[];
  try {
    names = (await tree.list(ADR_DIR)).filter((name) => name.endsWith(ADR_EXT)).sort();
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') warnings.push(`${ADR_DIR}: ${(e as Error).message}`);
    names = [];
  }
  const texts = await mapInBatches(names.filter((name) => wanted(path.basename(name, ADR_EXT))), async (name) => {
    const file = `${ADR_DIR}/${name}`;
    try {
      return { file, text: await tree.read(file), error: null };
    } catch (e) {
      return { file, text: '', error: (e as Error).message };
    }
  }, tree.parallel);
  const adrs: ParsedAdr[] = [];
  for (const { file, text, error } of texts) {
    if (error !== null) warnings.push(`${file}: ${error}`);
    const parsed = error === null ? parseAdr(text, file, warnings) : null;
    if (parsed) adrs.push(parsed);
  }
  return { adrs, slugs: names.map((name) => path.basename(name, ADR_EXT)) };
}

function buildAdrs(parsed: ParsedAdr[], slugs: Set<string>, store: LangStore, mapped: Set<string>, featureIds: Set<string>, warnings: string[]): LanternAdr[] {
  return parsed.map((adr) => build(adr, slugs, store, mapped, featureIds, warnings));
}

function build(adr: ParsedAdr, slugs: Set<string>, store: LangStore, mapped: Set<string>, featureIds: Set<string>, warnings: string[]): LanternAdr {
  const textOf = (key: string) => store.text(`adr/${adr.slug}.json`, key, `adr ${adr.slug} ${key}`);
  let supersededBy = adr.supersededBy;
  if (supersededBy && (supersededBy === adr.slug || !slugs.has(supersededBy))) {
    warnings.push(`${adr.file}: superseded by "${supersededBy}", which is not another ADR in ${ADR_DIR}`);
    supersededBy = null;
  }
  const features = adr.features
    .filter((f) => {
      const known = featureIds.has(f.id);
      if (!known) warnings.push(`${f.where}: unknown feature "${f.id}"; link skipped`);
      return known;
    })
    .map((f) => f.id);
  const cites: LanternCite[] = adr.cites.map((c) => {
    const isMapped = mapped.has(c.path);
    if (!isMapped) warnings.push(`${c.where}: cites ${c.path}, which is not a mapped file`);
    return { path: c.path, symbol: c.symbol, mapped: isMapped };
  });
  const required = { title: textOf('title'), doing: textOf('doing'), why: textOf('why') };
  for (const [key, value] of Object.entries(required)) {
    if (!value) warnings.push(`${adr.file}: no text for "${key}" (write it in .lantern/lang/<code>/adr/${adr.slug}.json)`);
  }
  return {
    slug: adr.slug,
    file: adr.file,
    opened: adr.opened,
    status: adr.status,
    supersededBy,
    features,
    cites,
    ...required,
    notDoing: textOf('not-doing'),
    revisit: textOf('revisit'),
  };
}

export { buildAdrs, parseAdr, readAdrs };
export type { ParsedAdr };
