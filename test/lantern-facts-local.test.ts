import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readPrFacts } from '../src/main/lantern-facts';
import { localPrs } from '../src/main/lantern-local';
import { readPrFileDiff } from '../src/main/lantern-prdiff';
import { readPrFile } from '../src/main/lantern-prfile';
import { compareId, parseCompareSpec } from '../src/shared/local-review';
import { copyTemplateFolder, git, makeTmp, removeTmp, write } from './helpers/git-repo';
import { runSync } from './helpers/lantern-plan-world';

const BRANCH = 'feat/limit';
const RECORD = '.lantern/local/feat__limit.branch';
const FACTS = '.lantern/local/feat__limit.facts';
const ABSENT = { present: false };
const ID = compareId('main', BRANCH);

const INPUT = {
  purpose: 'The limit is five.',
  facts: [
    { id: 'a.cap', change: '~', block: 'rules', reason: 'domain', decided: 'ticket', scope: 'app', say: 'At most five items are kept.', was: 'At most one item was kept.', why: 'The ticket asks for five.', anchors: [{ path: 'src/a.ts', symbol: 'LIMIT' }] },
  ],
};

let root: string;
let extra: string[];

function commitAll(message: string, ...paths: string[]) {
  git(root, ['add', ...paths]);
  git(root, ['commit', '-q', '-m', message]);
}

function sync(cwd: string, ...args: string[]) {
  const run = runSync(cwd, ...args);
  expect(run.status, run.stderr + run.stdout).toBe(0);
}

function writeRecordAndFacts(cwd = root) {
  write(cwd, '.ai/tmp/facts.json', JSON.stringify(INPUT));
  sync(cwd, 'pr', '--base', 'main', '--branch', BRANCH, '--reason', 'src/a.ts=Raises the cap.', '--summary', 'A higher cap');
  sync(cwd, 'facts', '--base', 'main', '--branch', BRANCH, '--facts-file', '.ai/tmp/facts.json');
}

const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const ledger = (id = ID, cwd = root) => readPrFacts(cwd, id);
const present = { present: true, ok: true, doc: { branch: BRANCH, facts: [{ id: 'a.cap' }] } };

async function shown(id: string, cwd = root) {
  const [pr] = await localPrs(cwd, [id], new Set());
  return pr;
}

function buildRepo(dir: string) {
  root = dir;
  git(root, ['init', '-q', '--template=', '-b', 'main']);
  write(root, '.git/info/exclude', '.ai/tmp/\n');
  write(root, '.lantern/features', 'core\n');
  write(root, 'src/a.ts', 'export const LIMIT = 1;\n');
  commitAll('base', '.');
  git(root, ['checkout', '-q', '-b', BRANCH]);
  write(root, 'src/a.ts', 'export const LIMIT = 5;\n');
  commitAll('cap', 'src/a.ts');
  writeRecordAndFacts();
}

beforeEach(() => {
  extra = [];
  const to = fs.realpathSync.native(makeTmp('lantern-facts-local-'));
  copyTemplateFolder('lantern-facts-local', buildRepo, to);
  root = to;
});

afterEach(async () => {
  for (const dir of [...extra, root]) await removeTmp(dir);
});

describe('the Ledger of a local comparison', () => {
  it('reads the facts sync.mjs wrote for a branch in a repo with no remote', async () => {
    expect(git(root, ['remote'])).toBe('');
    expect(read(FACTS)).not.toMatch(/^# /m);
    expect(read(FACTS)).not.toContain('#url');
    expect(await ledger()).toMatchObject(present);
  });

  it('opens the branch code and diff while another branch is checked out', async () => {
    git(root, ['checkout', '-q', 'main']);
    write(root, 'src/a.ts', 'export const LIMIT = 99;\n');
    expect(await ledger()).toMatchObject(present);
    expect(await readPrFile(root, ID, 'src/a.ts')).toMatchObject({ ok: true, text: 'export const LIMIT = 5;\n', version: 'branch' });
    const diff = await readPrFileDiff(root, ID, 'src/a.ts');
    expect(diff.ok && diff.diff).toContain('+export const LIMIT = 5;');
    expect(diff.ok && diff.diff).not.toContain('99');
  });

  it('reads the facts for the origin/ spelling of the branch', async () => {
    git(root, ['update-ref', `refs/remotes/origin/${BRANCH}`, BRANCH]);
    expect(await ledger(compareId('main', `origin/${BRANCH}`))).toMatchObject(present);
  });

  it('is absent without a facts file, and without a record', async () => {
    fs.rmSync(path.join(root, FACTS));
    expect(await ledger()).toEqual(ABSENT);
    writeRecordAndFacts();
    fs.rmSync(path.join(root, RECORD));
    expect(await ledger()).toEqual(ABSENT);
  });

  it('is absent once the branch has moved past the record', async () => {
    write(root, 'src/a.ts', 'export const LIMIT = 6;\n');
    commitAll('higher', 'src/a.ts');
    expect(await ledger()).toEqual(ABSENT);
  });

  it.each([
    ['#head', /^#head .*$/m, `#head ${'0'.repeat(40)}`],
    ['#branch', /^#branch .*$/m, '#branch feat/other'],
  ])('is absent when the facts carry another %s than the comparison', async (_name, line, other) => {
    write(root, FACTS, read(FACTS).replace(line, other));
    expect(await ledger()).toEqual(ABSENT);
  });

  it.each([
    ['unreadable', 'lantern-facts 1\nnonsense\n'],
    ['too large', `lantern-facts 1\n${'#say x\n'.repeat(200000)}`],
  ])('shows a %s facts file with the error a numbered pull request shows', async (_name, text) => {
    write(root, FACTS, text);
    write(root, '.lantern/prs/7.facts', text);
    const numbered = await readPrFacts(root, '7');
    expect(numbered).toMatchObject({ present: true, ok: false });
    expect(await ledger()).toEqual(numbered);
    write(root, 'src/a.ts', 'export const LIMIT = 6;\n');
    commitAll('higher', 'src/a.ts');
    expect(await ledger()).toEqual(ABSENT);
  });

  it('does not follow a facts file that leads out of the project', async () => {
    const outside = makeTmp('lantern-facts-outside-');
    extra.push(outside);
    write(outside, 'x.facts', read(FACTS));
    fs.rmSync(path.join(root, FACTS));
    fs.symlinkSync(path.join(outside, 'x.facts'), path.join(root, FACTS), 'file');
    expect(await ledger()).toEqual(ABSENT);
  });

  it('has none for uncommitted changes', async () => {
    expect(await ledger(compareId('main', '@'))).toEqual(ABSENT);
  });

  it('gives a numbered pull request only its own facts file', async () => {
    expect(await readPrFacts(root, '7')).toEqual(ABSENT);
    write(root, '.lantern/prs/7.facts', read(FACTS).replace(/^#head .*$/m, `#head ${'0'.repeat(40)}`));
    expect(await readPrFacts(root, '7')).toMatchObject({ present: true, ok: true });
  });

  it('works in a linked worktree and in the checkout it is mirrored to', async () => {
    git(root, ['checkout', '-q', 'main']);
    fs.rmSync(path.join(root, '.lantern', 'local'), { recursive: true });
    const tree = `${root}-tree`;
    extra.push(tree);
    git(root, ['worktree', 'add', '-q', tree, BRANCH]);
    writeRecordAndFacts(tree);
    expect(await ledger(ID, tree)).toMatchObject(present);
    expect(await ledger()).toMatchObject(present);
  });

  it('changes the comparison revision when the facts are written, so an open view reads them', async () => {
    const facts = read(FACTS);
    fs.rmSync(path.join(root, FACTS));
    const without = (await shown(ID)).revision;
    write(root, FACTS, facts);
    const withFacts = (await shown(ID)).revision;
    expect(withFacts).not.toBe(without);
    expect((await shown(ID)).revision).toBe(withFacts);
  });
});

describe('a comparison against HEAD', () => {
  const HEAD = parseCompareSpec('main..HEAD') as string;

  it('shows what the record of the checked-out branch holds', async () => {
    expect(await shown(HEAD)).toMatchObject({ summary: 'A higher cap', files: [{ path: 'src/a.ts', reason: 'Raises the cap.' }] });
    expect(await ledger(HEAD)).toEqual(await ledger());
    expect(await ledger(HEAD)).toMatchObject(present);
  });

  it('has no record when HEAD is detached', async () => {
    git(root, ['checkout', '-q', '--detach']);
    expect((await shown(HEAD)).summary).toBeUndefined();
    expect(await ledger(HEAD)).toEqual(ABSENT);
  });
});
