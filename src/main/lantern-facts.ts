import fs from 'node:fs';
import path from 'node:path';
import { DEV_PROFILE } from '../shared/config';
import { LANTERN_DIR } from '../shared/project-data';
import { parseFacts } from './lantern-facts-parse';
import type { LedgerRead } from '../shared/lantern-facts';

const FACTS_DIR = `${LANTERN_DIR}/prs`;
const FACTS_EXT = '.facts';
const PR_ID = /^\d{1,12}$/;
const MAX_FACTS_BYTES = 1024 * 1024;
const ABSENT: LedgerRead = { present: false };

interface FactsOptions {
  dev?: boolean;
}

function unreadable(error: string): LedgerRead {
  return { present: true, ok: false, error };
}

async function readPrFacts(project: unknown, prId: unknown, { dev = DEV_PROFILE }: FactsOptions = {}): Promise<LedgerRead> {
  if (!dev || typeof project !== 'string' || !project.trim() || typeof prId !== 'string' || !PR_ID.test(prId)) return ABSENT;
  const file = path.join(path.resolve(project), FACTS_DIR, `${prId}${FACTS_EXT}`);
  let size: number;
  try {
    const stat = await fs.promises.stat(file);
    if (!stat.isFile()) return ABSENT;
    size = stat.size;
  } catch {
    return ABSENT;
  }
  if (size > MAX_FACTS_BYTES) return unreadable('the facts file is too large to read');
  try {
    const res = parseFacts(await fs.promises.readFile(file, 'utf8'));
    return res.doc ? { present: true, ok: true, doc: res.doc } : unreadable(res.error);
  } catch (e) {
    return unreadable((e as Error).message);
  }
}

async function readRegisteredPrFacts(isRegistered: (dir: string) => boolean, project: unknown, prId: unknown, options?: FactsOptions): Promise<LedgerRead> {
  if (typeof project !== 'string' || !project.trim() || !isRegistered(project)) return ABSENT;
  return readPrFacts(project, prId, options);
}

export { readPrFacts, readRegisteredPrFacts };
