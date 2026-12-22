import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHostStatus } from '../src/main/lantern-host-status';
import { readPrFileDiff } from '../src/main/lantern-prdiff';
import { loadPrs, loadPrsDetailed } from '../src/main/lantern-prs';
import { startFakeBitbucket } from './helpers/fake-bitbucket';
import { branchOff, commitFile, commitRecord, git, makeWorldFrom, mergeNoFf, removeTmp, setRemoteUrl } from './helpers/git-repo';
import type { World } from './helpers/git-repo';
import { BITBUCKET_ORIGIN, ENV } from './helpers/host-world';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const MERGED_AT = '2026-09-20T10:00:00.000Z';
const NO_HEAD = 'd'.repeat(40);

let world: World;

afterEach(async () => {
  await removeTmp(world.dir);
});

function branchWithRecord(project: string, id: number, branch: string, base = 'main') {
  branchOff(project, branch, base);
  const head = commitFile(project, `src/pr${id}.ts`, `export const pr = ${id};\n`, `work ${id}`);
  commitRecord(project, { id, branch, base, head, files: [`+ src/pr${id}.ts`] });
  git(project, ['push', '-q', 'origin', branch]);
}

function history() {
  return makeWorldFrom('shallow-history', ({ project }) => {
    branchWithRecord(project, 12, 'feat/merged');
    git(project, ['checkout', '-q', 'main']);
    git(project, ['merge', '-q', '--no-ff', '-m', 'Merged in feat/merged (pull request #12)', 'feat/merged'], MERGED_AT);

    branchOff(project, 'chore/lower', 'main');
    git(project, ['push', '-q', 'origin', 'chore/lower']);
    branchWithRecord(project, 14, 'feat/stacked', 'chore/lower');
    git(project, ['checkout', '-q', 'chore/lower']);
    git(project, ['merge', '-q', '--no-ff', '-m', 'Merged in feat/stacked (pull request #14)', 'feat/stacked']);
    mergeNoFf(project, 'chore/lower', 11);

    commitRecord(project, { id: 15, branch: 'feat/copied', head: NO_HEAD });
    commitFile(project, 'src/later.ts', 'export {};\n', 'later work');

    branchWithRecord(project, 16, 'feat/open');
    git(project, ['checkout', '-q', 'main']);
    git(project, ['push', '-q', 'origin', 'main']);
    git(project, ['push', '-q', 'origin', '--delete', 'feat/merged', 'feat/stacked', 'chore/lower']);
    git(project, ['branch', '-q', '-D', 'feat/merged', 'feat/stacked', 'chore/lower']);
  });
}

function commitDeclined(project: string) {
  commitRecord(project, { id: 13, branch: 'feat/dropped', head: NO_HEAD });
}

function shallowClone() {
  const clone = path.join(world.dir, 'shallow');
  git(world.dir, ['clone', '-q', '--depth', '1', '--no-single-branch', pathToFileURL(world.origin).href, clone]);
  commitDeclined(clone);
  return clone;
}

async function states(root: string) {
  const { prs } = await loadPrs(root, new Set());
  return Object.fromEntries(prs.map((pr) => [pr.id, pr.state]));
}

describe('pull request states in a shallow clone', () => {
  it('reads a merged pull request from the record in the base tree and keeps a declined one declined', async () => {
    world = history();
    const clone = shallowClone();
    expect(git(clone, ['rev-parse', '--is-shallow-repository'])).toBe('true');

    expect(await states(clone)).toEqual({ 12: 'merged', 13: 'closed', 14: 'merged', 15: 'merged', 16: 'open' });

    const { prs } = await loadPrs(clone, new Set());
    expect(prs.find((pr) => pr.id === '12')).not.toHaveProperty('mergedAt');
    expect((await readPrFileDiff(clone, '12', 'src/pr12.ts')).reason).toBe('the pull request commits are not available locally');
  });

  it('finds the merge commit and its date on the next load after the history is fetched', async () => {
    world = history();
    const clone = shallowClone();
    await states(clone);

    git(clone, ['fetch', '-q', '--unshallow', 'origin']);

    const load = await loadPrsDetailed(clone, new Set());
    const merged = load.prs.find((pr) => pr.id === '12');
    expect(merged?.state).toBe('merged');
    expect(new Date(merged?.mergedAt as string).toISOString()).toBe(MERGED_AT);
    expect(load.mergeCommits.get('12')).toBe(git(clone, ['log', '-1', '--format=%H', '--grep=#12)', 'origin/main']));
    expect(await states(clone)).toMatchObject({ 13: 'closed', 15: 'closed', 16: 'open' });
  });

  it('lets the host correct a merge read from the base tree, even one the host would not be asked about from history', async () => {
    world = history();
    const clone = shallowClone();
    setRemoteUrl(clone, BITBUCKET_ORIGIN);
    const fake = await startFakeBitbucket();
    try {
      for (const [id, answer] of [[12, 'MERGED'], [13, 'DECLINED'], [14, 'MERGED'], [15, 'DECLINED'], [16, 'OPEN']] as const) fake.state(id, answer);
      const host = createHostStatus({ baseUrl: fake.baseUrl, env: ENV, timeoutMs: 1000 });
      const before = await loadPrsDetailed(clone, new Set(), host);
      await host.refresh(clone, before.prs);
      const { prs } = await loadPrsDetailed(clone, new Set(), host);

      expect(Object.fromEntries(prs.map((pr) => [pr.id, pr.state]))).toEqual({ 12: 'merged', 13: 'declined', 14: 'merged', 15: 'declined', 16: 'open' });
    } finally {
      await fake.close();
    }
  });

  it('leaves every state of a full clone as the history says', async () => {
    world = history();
    commitDeclined(world.project);

    expect(await states(world.project)).toEqual({ 12: 'merged', 13: 'closed', 14: 'merged', 15: 'closed', 16: 'open' });
  });
});
