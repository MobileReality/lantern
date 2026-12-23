import fs from 'node:fs';
import path from 'node:path';
import { isLocalId } from '../shared/local-review';
import { LANTERN_DIR } from '../shared/project-data';
import { regularFileInside } from './filecontent';
import { parseFacts } from './lantern-facts-parse';
import { git } from './lantern-git';
import { comparisonRecord } from './lantern-local';
import { BRANCH_DIR, FACTS_EXT, branchFactsFileName } from './lantern-pr-parse';
import { resolvePrRevisions, unreadableReason } from './lantern-pr-revisions';
import { loadPrsDetailed } from './lantern-prs';
import type { LedgerRead } from '../shared/lantern-facts';

const FACTS_DIR = `${LANTERN_DIR}/prs`;
const PR_ID = /^\d{1,12}$/;
const MAX_FACTS_BYTES = 1024 * 1024;
const ABSENT: LedgerRead = { present: false };

function unreadable(error: string): LedgerRead {
  return { present: true, ok: false, error };
}

function readFactsText(text: string): LedgerRead {
  if (Buffer.byteLength(text) > MAX_FACTS_BYTES) return unreadable('the facts file is too large to read');
  const res = parseFacts(text);
  return res.doc ? { present: true, ok: true, doc: res.doc } : unreadable(res.error);
}

async function readDiskFacts(file: string): Promise<LedgerRead | null> {
  let size: number;
  try {
    const stat = await fs.promises.stat(file);
    if (!stat.isFile()) return null;
    size = stat.size;
  } catch {
    return null;
  }
  if (size > MAX_FACTS_BYTES) return unreadable('the facts file is too large to read');
  try {
    return readFactsText(await fs.promises.readFile(file, 'utf8'));
  } catch (e) {
    return unreadable((e as Error).message);
  }
}

async function readGitFacts(root: string, prId: string): Promise<LedgerRead> {
  try {
    const load = await loadPrsDetailed(root, new Set());
    const pr = load.prs.find((p) => p.id === prId);
    if (!pr || unreadableReason(pr)) return ABSENT;
    const revisions = await resolvePrRevisions(root, pr, load);
    if (!revisions) return ABSENT;
    const shown = await git(root, ['show', `${revisions.branch}:./${FACTS_DIR}/${prId}${FACTS_EXT}`]);
    return shown.ok ? readFactsText(shown.stdout) : ABSENT;
  } catch {
    return ABSENT;
  }
}

async function readLocalFacts(root: string, id: string): Promise<LedgerRead> {
  try {
    const record = await comparisonRecord(root, id);
    if (!record) return ABSENT;
    const file = regularFileInside(fs.realpathSync(root), `${BRANCH_DIR}/${branchFactsFileName(record.branch)}`);
    const read = file ? await readDiskFacts(file) : null;
    if (!read) return ABSENT;
    const stale = read.present && read.ok && (read.doc.branch !== record.branch || read.doc.head !== record.head);
    return stale ? ABSENT : read;
  } catch {
    return ABSENT;
  }
}

async function readPrFacts(project: unknown, prId: unknown): Promise<LedgerRead> {
  if (typeof project !== 'string' || !project.trim() || typeof prId !== 'string') return ABSENT;
  const root = path.resolve(project);
  if (isLocalId(prId)) return readLocalFacts(root, prId);
  if (!PR_ID.test(prId)) return ABSENT;
  return (await readDiskFacts(path.join(root, FACTS_DIR, `${prId}${FACTS_EXT}`))) ?? readGitFacts(root, prId);
}

async function readRegisteredPrFacts(isRegistered: (dir: string) => boolean, project: unknown, prId: unknown): Promise<LedgerRead> {
  if (typeof project !== 'string' || !project.trim() || !isRegistered(project)) return ABSENT;
  return readPrFacts(project, prId);
}

export { readPrFacts, readRegisteredPrFacts };
