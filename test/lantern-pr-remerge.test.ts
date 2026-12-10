import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readPrFacts } from '../src/main/lantern-facts';
import { readPrFileDiff, readPrFileStats } from '../src/main/lantern-prdiff';
import { resolvePrRevisions } from '../src/main/lantern-pr-revisions';
import { readPrFile } from '../src/main/lantern-prfile';
import { loadPrsDetailed } from '../src/main/lantern-prs';
import { branchOff, commitFile, commitRecord, git, makeWorld, mergeNoFf } from './helpers/git-repo';
import type { World } from './helpers/git-repo';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const BRANCH = 'feat/twice';
const ID = 20;
const FACTS_FILE = `.lantern/prs/${ID}.facts`;
const FACTS = 'lantern-facts 1\n';

let world: World;

beforeEach(() => {
  world = makeWorld();
  commitFile(world.project, 'src/old.ts', 'export const old = 1;\n', 'add old');
  git(world.project, ['push', '-q', 'origin', 'main']);
});

afterEach(() => {
  fs.rmSync(world.dir, { recursive: true, force: true });
});

interface Twice {
  first: string;
  second: string;
}

function mergedTwice(options: { baseBackIntoBranch?: boolean } = {}): Twice {
  const { project } = world;
  branchOff(project, BRANCH);
  commitFile(project, 'src/app.ts', 'export {};\nexport const added = 2;\n', 'edit app');
  commitFile(project, 'src/shared.ts', 'export const shared = 1;\n', 'add shared');
  commitFile(project, 'src/tangled.ts', 'export const tangled = 1;\n// keep\n// keep\n// keep\n', 'add tangled');
  git(project, ['rm', '-q', 'src/old.ts']);
  git(project, ['commit', '-q', '-m', 'drop old']);
  const head = git(project, ['rev-parse', 'HEAD']);
  commitRecord(project, { id: ID, branch: BRANCH, head, files: ['~ src/app.ts', '+ src/shared.ts', '+ src/tangled.ts', '- src/old.ts'] });
  git(project, ['checkout', '-q', 'main']);
  mergeNoFf(project, BRANCH, ID);
  const first = git(project, ['rev-parse', 'HEAD']);

  commitFile(project, 'src/foreign.ts', 'export const foreign = 1;\n', 'another change lands');
  commitFile(project, 'src/app.ts', 'export {};\nexport const added = 2;\n// foreign edit\n', 'another change edits app');
  commitFile(project, 'src/tangled.ts', 'export const tangled = 1;\n// keep\n// keep\n// keep\nexport const foreignTangled = 1;\n', 'another change edits tangled');

  git(project, ['checkout', '-q', BRANCH]);
  if (options.baseBackIntoBranch) git(project, ['merge', '-q', '--no-edit', 'main']);
  commitFile(project, 'src/followup.ts', 'export const followup = 1;\n', 'follow-up');
  commitFile(project, 'src/shared.ts', 'export const shared = 1;\nexport const sharedFollow = 2;\n', 'follow-up edits shared');
  commitFile(project, 'src/tangled.ts', 'export const tangled = 2;\n// keep\n// keep\n// keep\nexport const foreignTangled = 1;\n', 'follow-up edits tangled');
  commitFile(project, FACTS_FILE, FACTS, 'facts');
  git(project, ['checkout', '-q', 'main']);
  mergeNoFf(project, BRANCH, ID);
  const second = git(project, ['rev-parse', 'HEAD']);
  commitFile(project, 'src/later.ts', 'export const later = 1;\n', 'main moves on');
  git(project, ['push', '-q', 'origin', 'main']);
  git(project, ['branch', '-q', '-D', BRANCH]);
  return { first, second };
}

async function revisionsOfTwice() {
  const load = await loadPrsDetailed(world.project, new Set());
  const pr = load.prs.find((p) => p.id === String(ID));
  if (!pr) throw new Error('pull request missing');
  return resolvePrRevisions(world.project, pr, load);
}

describe.each([
  ['merged, then merged again after follow-up commits', {}],
  ['merged again after the branch took the base back in', { baseBackIntoBranch: true }],
])('a pull request %s', (_label, options) => {
  it('counts the files of every merge and none that landed on the base in between', async () => {
    mergedTwice(options);
    const stats = await readPrFileStats(world.project, String(ID));
    expect(Object.keys(stats).sort()).toEqual([FACTS_FILE, `.lantern/prs/${ID}.pr`, 'src/app.ts', 'src/followup.ts', 'src/old.ts', 'src/shared.ts', 'src/tangled.ts'].sort());
    expect(stats['src/app.ts']).toEqual({ added: 1, removed: 0 });
    expect(stats['src/old.ts']).toEqual({ added: 0, removed: 1 });
    expect(stats['src/followup.ts']).toEqual({ added: 1, removed: 0 });
    expect(stats['src/shared.ts']).toEqual({ added: 2, removed: 0 });
  });

  it('shows a file only the first merge touched as that merge changed it', async () => {
    mergedTwice(options);
    const res = await readPrFileDiff(world.project, String(ID), 'src/app.ts');
    expect(res.ok).toBe(true);
    expect(res.diff).toContain('+export const added = 2;');
    expect(res.diff).not.toContain('foreign edit');
  });

  it('shows a file only the second merge touched as that merge changed it', async () => {
    mergedTwice(options);
    const res = await readPrFileDiff(world.project, String(ID), 'src/followup.ts');
    expect(res.diff).toContain('+export const followup = 1;');
  });

  it('shows a file both merges touched from before the first merge to after the second', async () => {
    mergedTwice(options);
    const res = await readPrFileDiff(world.project, String(ID), 'src/shared.ts');
    expect(res.diff).toContain('new file mode');
    expect(res.diff).toContain('+export const shared = 1;');
    expect(res.diff).toContain('+export const sharedFollow = 2;');
  });

  it('shows the whole span of a file that something else changed between the merges, that change included', async () => {
    mergedTwice(options);
    const res = await readPrFileDiff(world.project, String(ID), 'src/tangled.ts');
    expect(res.diff).toContain('+export const tangled = 2;');
    expect(res.diff).toContain('+export const foreignTangled = 1;');
    expect(res.diff).not.toContain('tangled = 1');
  });

  it('shows nothing for a file that landed on the base between the merges', async () => {
    mergedTwice(options);
    expect((await readPrFileDiff(world.project, String(ID), 'src/foreign.ts')).diff).toBe('');
    expect((await readPrFileDiff(world.project, String(ID), 'src/later.ts')).diff).toBe('');
  });

  it('shows a file the first merge removed as removed, and reads its old text', async () => {
    mergedTwice(options);
    const diff = await readPrFileDiff(world.project, String(ID), 'src/old.ts');
    expect(diff.diff).toContain('deleted file mode');
    expect(diff.diff).toContain('-export const old = 1;');
    const file = await readPrFile(world.project, String(ID), 'src/old.ts');
    expect(file).toMatchObject({ ok: true, version: 'before', text: 'export const old = 1;\n' });
  });

  it('reads a file as the merge that last touched it left it', async () => {
    mergedTwice(options);
    const app = await readPrFile(world.project, String(ID), 'src/app.ts');
    expect(app.text).toBe('export {};\nexport const added = 2;\n');
    const followup = await readPrFile(world.project, String(ID), 'src/followup.ts');
    expect(followup.text).toBe('export const followup = 1;\n');
  });

  it('reads the facts from the latest merge', async () => {
    const { second } = mergedTwice(options);
    const revisions = await revisionsOfTwice();
    expect(revisions?.branch).toBe(second);
    expect(revisions?.before).toBe(git(world.project, ['rev-parse', `${second}^1`]));
    fs.rmSync(path.join(world.project, FACTS_FILE));
    expect(await readPrFacts(world.project, String(ID))).toMatchObject({ present: true });
  });
});

describe('a pull request merged once', () => {
  function mergedOnce() {
    const { project } = world;
    branchOff(project, 'feat/once');
    commitFile(project, 'src/app.ts', 'export {};\nexport const added = 2;\n', 'edit app');
    const head = git(project, ['rev-parse', 'HEAD']);
    commitRecord(project, { id: 30, branch: 'feat/once', head, files: ['~ src/app.ts'] });
    git(project, ['checkout', '-q', 'main']);
    mergeNoFf(project, 'feat/once', 30);
    return git(project, ['rev-parse', 'HEAD']);
  }

  it('keeps the merge commit and its first parent as the only range', async () => {
    const merge = mergedOnce();
    const load = await loadPrsDetailed(world.project, new Set());
    const pr = load.prs.find((p) => p.id === '30');
    const revisions = await resolvePrRevisions(world.project, pr!, load);
    expect(revisions).toEqual({ branch: merge, before: git(world.project, ['rev-parse', `${merge}^1`]) });
  });

  it('does not take a later commit that only mentions the number for a second merge', async () => {
    mergedOnce();
    commitFile(world.project, 'src/note.ts', 'export const note = 1;\n', 'docs: explain pull request #30');
    commitFile(world.project, 'src/more.ts', 'export const more = 1;\n', 'revert: undo the notes of pull request #30');
    git(world.project, ['push', '-q', 'origin', 'main']);
    const stats = await readPrFileStats(world.project, '30');
    expect(Object.keys(stats).sort()).toEqual(['.lantern/prs/30.pr', 'src/app.ts']);
  });

  it('does not take a merge of another pull request that names this one in its body', async () => {
    mergedOnce();
    branchOff(world.project, 'feat/other');
    commitFile(world.project, 'src/other.ts', 'export const other = 1;\n', 'other work');
    git(world.project, ['checkout', '-q', 'main']);
    git(world.project, ['merge', '-q', '--no-ff', '-m', 'Merged in feat/other (pull request #31)\n\nBuilds on pull request #30', 'feat/other']);
    git(world.project, ['push', '-q', 'origin', 'main']);
    const stats = await readPrFileStats(world.project, '30');
    expect(Object.keys(stats).sort()).toEqual(['.lantern/prs/30.pr', 'src/app.ts']);
  });
});

describe('a pull request number that two merges share', () => {
  function mergeAs(branch: string, subject: string) {
    git(world.project, ['checkout', '-q', 'main']);
    git(world.project, ['merge', '-q', '--no-ff', '-m', subject, branch]);
  }

  function firstMergeThenFollowUp(branch: string, firstSubject: string) {
    const { project } = world;
    branchOff(project, branch);
    commitFile(project, 'src/first.ts', 'export const first = 1;\n', 'first work');
    commitRecord(project, { id: 40, branch, head: git(project, ['rev-parse', 'HEAD']), files: ['+ src/first.ts', '+ src/second.ts'] });
    mergeAs(branch, firstSubject);
    git(project, ['checkout', '-q', branch]);
    commitFile(project, 'src/second.ts', 'export const second = 1;\n', 'second work');
    mergeAs(branch, `Merge pull request #40 from owner/${branch}`);
    git(project, ['push', '-q', 'origin', 'main']);
  }

  const files = async () => Object.keys(await readPrFileStats(world.project, '40')).sort();

  it('does not join an unrelated merge of the same number that came earlier in the history', async () => {
    const { project } = world;
    branchOff(project, 'other/upstream-old');
    commitFile(project, 'src/upstream.ts', 'export const upstream = 1;\n', 'upstream work');
    mergeAs('other/upstream-old', 'Merge pull request #40 from other/upstream-old');
    for (const n of [1, 2, 3]) commitFile(project, `src/moves${n}.ts`, `export const moves${n} = 1;\n`, `main moves ${n}`);
    branchOff(project, 'feat/mine');
    commitFile(project, 'src/mine.ts', 'export const mine = 1;\n', 'my work');
    commitRecord(project, { id: 40, branch: 'feat/mine', head: git(project, ['rev-parse', 'HEAD']), files: ['+ src/mine.ts'] });
    mergeAs('feat/mine', 'Merge pull request #40 from me/feat/mine');
    git(project, ['push', '-q', 'origin', 'main']);
    expect(await files()).toEqual(['.lantern/prs/40.pr', 'src/mine.ts']);
    expect((await readPrFileDiff(project, '40', 'src/upstream.ts')).diff).toBe('');
    expect((await readPrFileDiff(project, '40', 'src/mine.ts')).diff).toContain('+export const mine = 1;');
  });

  it('joins the earlier merge when its subject names the branch in the language of the host', async () => {
    firstMergeThenFollowUp('feat/loc', 'Scalono feat/loc (pull request #40)');
    expect(await files()).toEqual(['.lantern/prs/40.pr', 'src/first.ts', 'src/second.ts']);
  });

  it('joins the earlier merge when its subject names owner and branch the way GitHub writes it', async () => {
    firstMergeThenFollowUp('feat/gh', 'Merge pull request #40 from owner/feat/gh');
    expect(await files()).toEqual(['.lantern/prs/40.pr', 'src/first.ts', 'src/second.ts']);
  });

  it('does not join an earlier merge whose branch only starts with the name of this one', async () => {
    firstMergeThenFollowUp('feat/long', 'Merged in feat/long-2 (pull request #40)');
    expect(await files()).toEqual(['src/second.ts']);
  });
});
