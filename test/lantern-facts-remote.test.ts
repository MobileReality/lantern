import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readPrFacts, readRegisteredPrFacts } from '../src/main/lantern-facts';
import { branchOff, commitFile, commitRecord, git, makeWorld, mergeNoFf } from './helpers/git-repo';
import type { World } from './helpers/git-repo';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const FACTS = fs.readFileSync(path.join(__dirname, 'fixtures', '117.facts'), 'utf8');
const FACTS_FILE = '.lantern/prs/117.facts';
const BRANCH = 'chore/shared-llm-module';

let world: World;

beforeEach(() => {
  world = makeWorld();
});

afterEach(() => {
  fs.rmSync(world.dir, { recursive: true, force: true });
});

function pushRecordedBranch(facts: string | null) {
  const { project } = world;
  branchOff(project, BRANCH);
  commitFile(project, 'src/app.ts', 'export const changed = 1;\n', 'change app');
  if (facts !== null) commitFile(project, FACTS_FILE, facts, 'facts');
  commitRecord(project, { id: 117, branch: BRANCH, head: git(project, ['rev-parse', 'HEAD']) });
  git(project, ['push', '-q', 'origin', BRANCH]);
  git(project, ['checkout', '-q', 'main']);
}

describe('reading a PR ledger that is not on disk', () => {
  it('reads the facts from the PR branch while another branch is checked out', async () => {
    pushRecordedBranch(FACTS);
    expect(fs.existsSync(path.join(world.project, FACTS_FILE))).toBe(false);
    const read = await readPrFacts(world.project, '117');
    expect(read).toMatchObject({ present: true, ok: true });
    expect(read.present && read.ok && read.doc.facts).toHaveLength(11);
  });

  it('prefers the copy on disk over the one on the branch', async () => {
    pushRecordedBranch(FACTS);
    fs.mkdirSync(path.join(world.project, '.lantern/prs'), { recursive: true });
    fs.writeFileSync(path.join(world.project, FACTS_FILE), 'lantern-facts 1\nnonsense\n');
    expect(await readPrFacts(world.project, '117')).toMatchObject({ present: true, ok: false });
  });

  it('turns a malformed facts file on the branch into an error line', async () => {
    pushRecordedBranch('lantern-facts 1\nnonsense\n');
    const read = await readPrFacts(world.project, '117');
    expect(read).toMatchObject({ present: true, ok: false });
    expect(read.present && !read.ok && read.error).toContain('cannot read');
  });

  it('refuses a file over the size limit on the branch', async () => {
    pushRecordedBranch(`${FACTS}#${'x'.repeat(1024 * 1024)}\n`);
    const read = await readPrFacts(world.project, '117');
    expect(read).toMatchObject({ present: true, ok: false });
    expect(read.present && !read.ok && read.error).toContain('too large');
  });

  it('finds nothing when the PR branch has no facts', async () => {
    pushRecordedBranch(null);
    expect(await readPrFacts(world.project, '117')).toEqual({ present: false });
  });

  it('finds nothing for a pull request with no record', async () => {
    pushRecordedBranch(FACTS);
    expect(await readPrFacts(world.project, '118')).toEqual({ present: false });
  });

  it('reads the facts of a merged PR from the merge result after its branch is gone', async () => {
    pushRecordedBranch(FACTS);
    mergeNoFf(world.project, BRANCH, 117);
    git(world.project, ['push', '-q', 'origin', 'main']);
    git(world.project, ['push', '-q', 'origin', '--delete', BRANCH]);
    git(world.project, ['fetch', '-q', '--prune', 'origin']);
    git(world.project, ['branch', '-q', '-D', BRANCH]);
    const head = git(world.project, ['rev-parse', `origin/main^2`]);
    branchOff(world.project, 'feat/other', 'HEAD~1');
    commitRecord(world.project, { id: 117, branch: BRANCH, head });
    expect(fs.existsSync(path.join(world.project, FACTS_FILE))).toBe(false);
    const read = await readRegisteredPrFacts(() => true, world.project, '117');
    expect(read).toMatchObject({ present: true, ok: true });
  });
});
