import path from 'node:path';
import { mapInBatches } from './lantern-batch';
import { git } from './lantern-git';
import { buildNodes } from './lantern-nodes';
import { MAP_DIR, ROOT_MAP_NAME, dirOf, parseMapFile } from './lantern-parse';
import type { ParsedRecord } from './lantern-parse';
import { isLocalId, localPrs } from './lantern-local';
import { REMOTE_PREFIX } from './lantern-pr-remote';
import { loadPlatformRules, resolvePlatform } from './lantern-platforms';
import { loadPrsDetailed } from './lantern-prs';
import type { PrLoadDetailed } from './lantern-prs';
import { loadPrEntries } from './lantern-prentries';
import { PR_DIR, parsePrRecord } from './lantern-pr-parse';
import { resolvePrRevisions } from './lantern-pr-revisions';
import { GIT_PARALLEL, showAt, tablesAt } from './lantern-revision';
import { LangStore, isLangCode, langFileFor, readPrimaryLang } from './lantern-texts';
import type { LanternPr, LanternPrOverlay } from './lantern-types';

const PR_ID = /^\d{1,12}$/;
const MAX_CACHED_OVERLAYS = 16;

const overlayCache = new Map<string, LanternPrOverlay>();

function remember(key: string, value: LanternPrOverlay) {
  overlayCache.delete(key);
  overlayCache.set(key, value);
  while (overlayCache.size > MAX_CACHED_OVERLAYS) overlayCache.delete(overlayCache.keys().next().value as string);
}

function emptyOverlay(prId: string, tip = ''): LanternPrOverlay {
  return { prId, tip, nodes: [], relations: [], missing: [], warnings: [] };
}

function mapFileOf(rel: string) {
  const dir = dirOf(rel);
  return dir === '.' ? `${MAP_DIR}/${ROOT_MAP_NAME}` : `${MAP_DIR}/${dir}.lantern`;
}

async function branchTip(root: string, pr: LanternPr) {
  const res = await git(root, ['rev-parse', '--verify', '--quiet', `${REMOTE_PREFIX}${pr.branch}^{commit}`]);
  return res.ok ? res.stdout.trim() : '';
}

async function readRecords(root: string, tip: string, wanted: Set<string>, warnings: string[]) {
  const mapFiles = [...new Set([...wanted].map(mapFileOf))].sort();
  const shown = await mapInBatches(mapFiles, async (file) => ({ file, text: await showAt(root, tip, file) }), GIT_PARALLEL);
  const records: ParsedRecord[] = [];
  for (const { file, text } of shown) {
    if (text === null) continue;
    const parsed = parseMapFile(text, file);
    warnings.push(...parsed.errors.map((e) => `origin/${e}`));
    records.push(...parsed.records.filter((r) => wanted.has(r.path)));
  }
  return { mapFiles, records };
}

async function addNodes(root: string, pr: LanternPr, tip: string, lang: string | undefined, overlay: LanternPrOverlay) {
  const kinds = new Map(pr.files.filter((f) => f.kind !== 'removed').map((f) => [f.path, f.kind]));
  if (!kinds.size) return;
  const { mapFiles, records } = await readRecords(root, tip, new Set(kinds.keys()), overlay.warnings);

  const primary = await readPrimaryLang(root);
  const code = isLangCode(lang) ? lang : primary;
  const langFiles = mapFiles.map((f) => langFileFor(f, MAP_DIR));
  const primaryTables = await tablesAt(root, tip, primary, langFiles, overlay.warnings);
  const codeTables = code === primary ? primaryTables : await tablesAt(root, tip, code, langFiles, overlay.warnings);

  const rules = await loadPlatformRules(root, overlay.warnings);
  const platformOf = (rel: string) => (rules.length >= 2 ? resolvePlatform(rules, rel) : null);
  const built = buildNodes(records, records.map(() => 'fresh' as const), LangStore.of(primary, code, primaryTables, codeTables), platformOf);
  overlay.nodes = built.nodes.map((n) => (kinds.get(n.path) === 'added' ? { ...n, prNew: true as const } : n));
  overlay.relations = built.relations;
  const found = new Set(records.map((r) => r.path));
  overlay.missing = [...kinds.keys()].filter((p) => !found.has(p));
}

async function recordsPr(root: string, revision: string, pr: LanternPr) {
  const name = `${pr.id}.pr`;
  const record = await showAt(root, revision, `${PR_DIR}/${name}`);
  return record !== null && parsePrRecord(record, name).pr?.head === pr.head;
}

// A record's head is the last commit outside .lantern, so without a merge commit the entries are only in a commit that already holds the record.
async function recordRevision(root: string, pr: LanternPr, load: PrLoadDetailed) {
  const own = await branchTip(root, pr);
  if (own && (await recordsPr(root, own, pr))) return own;
  for (const tip of [...(load.baseTips.get(pr.base) ?? []).map((base) => base.sha), 'HEAD']) {
    const res = await git(root, ['log', '-1', '--format=%H', tip, '--', `${PR_DIR}/${pr.id}.pr`]);
    const commit = res.ok ? res.stdout.trim() : '';
    if (commit && (await recordsPr(root, commit, pr))) return commit;
  }
  return '';
}

async function mergedRevision(root: string, pr: LanternPr, load: PrLoadDetailed | null) {
  if (!load || pr.state !== 'merged') return '';
  if (!load.mergeCommits.has(pr.id)) return recordRevision(root, pr, load);
  return (await resolvePrRevisions(root, pr, load))?.branch ?? '';
}

// A squash or rebase merge leaves the branch head outside HEAD's history, so a merged pull request is recognised by its record too.
async function contains(root: string, pr: LanternPr, revision: string) {
  if ((await git(root, ['merge-base', '--is-ancestor', revision, 'HEAD'])).ok) return true;
  return pr.state === 'merged' && (await recordsPr(root, 'HEAD', pr));
}

async function loadPrOverlay(project: unknown, prId: unknown, lang?: string): Promise<LanternPrOverlay> {
  if (typeof project !== 'string' || !project.trim() || typeof prId !== 'string' || !(PR_ID.test(prId) || isLocalId(prId))) return emptyOverlay(typeof prId === 'string' ? prId : '');
  try {
    const root = path.resolve(project);
    const load = isLocalId(prId) ? null : await loadPrsDetailed(root, new Set());
    const prs = load ? load.prs : await localPrs(root, [prId], new Set());
    const pr = prs.find((p) => p.id === prId);
    if (!pr) return emptyOverlay(prId);
    const open = pr.state === 'open';
    const named = !!(pr.primitives?.length || pr.adrs?.length);
    const revision = open ? (pr.tip ?? (await branchTip(root, pr))) : named ? await mergedRevision(root, pr, load) : '';
    if (!revision) return emptyOverlay(prId);
    const newer = named && !(await contains(root, pr, revision));
    const key = [root, prId, revision, lang ?? '', newer, JSON.stringify([pr.primitives, pr.adrs])].join('\0');
    const cached = overlayCache.get(key);
    if (cached) return cached;
    const overlay = emptyOverlay(prId, revision);
    if (open) await addNodes(root, pr, revision, lang, overlay);
    if (named) {
      const files = load ? ((await resolvePrRevisions(root, pr, load))?.branch ?? '') : revision;
      overlay.entries = { ...(await loadPrEntries(root, pr, { entries: revision, files }, lang, overlay.warnings)), newer };
    }
    remember(key, overlay);
    return overlay;
  } catch (e) {
    return { ...emptyOverlay(prId), warnings: [`pull request overlay: ${(e as Error).message}`] };
  }
}

async function loadRegisteredPrOverlay(isRegistered: (dir: string) => boolean, project: unknown, prId: unknown, lang?: string): Promise<LanternPrOverlay> {
  if (typeof project !== 'string' || !project.trim() || !isRegistered(project)) return emptyOverlay(typeof prId === 'string' ? prId : '');
  return loadPrOverlay(project, prId, lang);
}

function overlayCacheSize() {
  return overlayCache.size;
}

export { loadPrOverlay, loadRegisteredPrOverlay, overlayCacheSize, MAX_CACHED_OVERLAYS };
