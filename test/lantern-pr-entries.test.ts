import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadGraph } from '../src/main/lantern';
import { hostStatus } from '../src/main/lantern-host-status';
import { readPrFile } from '../src/main/lantern-prfile';
import { loadPrOverlay } from '../src/main/lantern-proverlay';
import { compareId } from '../src/shared/local-review';
import { branchOff, commitFile, commitRecord, git, makeWorld, makeWorldFrom, mergeNoFf, prRecord, squashMerge, write } from './helpers/git-repo';
import type { World } from './helpers/git-repo';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

let world: World;

beforeEach(() => {
  world = makeWorld();
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(world.dir, { recursive: true, force: true });
});

const PRIMS = '.lantern/sections/primitives.section';
const EN = '.lantern/lang/en';
const PL = '.lantern/lang/pl';
const REFS = ['#primitive added new-one', '#primitive expanded old-one', '#primitive used steady', '#adr added new-adr', '#adr superseded old-adr'];

const section = (...lines: string[]) => ['lantern-section 1', '# primitives', '', 'group core', ...lines, ''].join('\n');
const adr = (slug: string, status: string, ...cites: string[]) => ['lantern-adr 1', `# ${slug}`, '#opened 2026-12-01', `#status ${status}`, ...cites.map((c) => `file ${c}`), ''].join('\n');
const texts = (text: Record<string, string>) => JSON.stringify({ text });
const adrTexts = (name: string) => texts({ title: `${name} title`, doing: `${name} doing`, why: `${name} why`, 'not-doing': `${name} not doing`, revisit: `${name} revisit` });

function commitAll(message: string) {
  git(world.project, ['add', '-A']);
  git(world.project, ['commit', '-q', '-m', message]);
}

function baseEntries() {
  const { project } = world;
  write(project, PRIMS, section('prim old-one in:core @ src/app.ts', 'prim steady in:core @ src/app.ts'));
  write(project, `${EN}/sections/primitives.json`, texts({ 'group core': 'Core rules', 'prim old-one': 'old text', 'prim steady': 'steady on disk' }));
  write(project, `.lantern/adr/old-adr.adr`, adr('old-adr', 'accepted', 'src/app.ts'));
  write(project, `${EN}/adr/old-adr.json`, adrTexts('old'));
  commitAll('base entries');
  git(project, ['push', '-q', 'origin', 'main']);
}

function prEntries() {
  const { project } = world;
  commitFile(project, 'src/new.ts', 'export const fresh = 1;\n', 'add source');
  write(project, PRIMS, section('prim old-one in:core @ src/app.ts', 'prim steady in:core @ src/app.ts', 'prim new-one core in:core @ src/new.ts#fresh src/gone.ts'));
  write(project, `${EN}/sections/primitives.json`, texts({ 'group core': 'Core rules', 'prim old-one': 'expanded text', 'prim steady': 'steady on branch', 'prim new-one': 'new text', 'prim new-one replaces': 'the old way' }));
  write(project, `${PL}/sections/primitives.json`, texts({ 'prim new-one': 'nowy tekst' }));
  write(project, `.lantern/adr/old-adr.adr`, adr('old-adr', 'superseded new-adr', 'src/app.ts'));
  write(project, `.lantern/adr/new-adr.adr`, adr('new-adr', 'accepted', 'src/new.ts'));
  write(project, `${EN}/adr/new-adr.json`, adrTexts('new'));
  commitAll('entries');
}

function openBranch(id: number, branch: string, extra: () => void = prEntries, refs = REFS) {
  const { project } = world;
  branchOff(project, branch);
  extra();
  const head = git(project, ['rev-list', '-1', 'HEAD', '--', '.', ':(exclude).lantern']);
  commitRecord(project, { id, branch, head, files: [...refs, '+ src/new.ts'] });
  git(project, ['push', '-q', 'origin', branch]);
  git(project, ['checkout', '-q', 'main']);
  return head;
}

function primitiveOf(overlay: Awaited<ReturnType<typeof loadPrOverlay>>, id: string) {
  return overlay.entries?.sections.flatMap((s) => s.primitives).find((p) => p.id === id);
}

const adrOf = (overlay: Awaited<ReturnType<typeof loadPrOverlay>>, slug: string) => overlay.entries?.adrs.find((a) => a.slug === slug);

describe('the primitives and ADRs of a pull request whose branch is not checked out', () => {
  beforeEach(() => {
    fs.rmSync(world.dir, { recursive: true, force: true });
    world = makeWorldFrom('pr-entries', (template) => {
      world = template;
      baseEntries();
      openBranch(9, 'feat/entries');
    });
  });

  it('come from the branch with their texts, cites and group', async () => {
    const ov = await loadPrOverlay(world.project, '9');
    expect(primitiveOf(ov, 'new-one')).toEqual({
      id: 'new-one',
      text: 'new text',
      replaces: 'the old way',
      importance: 'core',
      group: 'core',
      cites: [
        { path: 'src/new.ts', symbol: 'fresh', mapped: true },
        { path: 'src/gone.ts', symbol: null, mapped: false },
      ],
    });
    expect(adrOf(ov, 'new-adr')).toMatchObject({ title: 'new title', doing: 'new doing', why: 'new why', notDoing: 'new not doing', revisit: 'new revisit', status: 'accepted' });
    expect(ov.entries?.sections[0].groups).toEqual([{ id: 'core', label: 'Core rules' }]);
  });

  it('carry the changed versions and say they are newer than the checkout', async () => {
    const ov = await loadPrOverlay(world.project, '9');
    expect(ov.entries?.newer).toBe(true);
    expect(primitiveOf(ov, 'old-one')?.text).toBe('expanded text');
    expect(adrOf(ov, 'old-adr')).toMatchObject({ status: 'superseded', supersededBy: 'new-adr', title: 'old title' });
  });

  it('hold only the entries the record names', async () => {
    openBranch(10, 'feat/one', prEntries, ['#primitive added new-one']);
    const ov = await loadPrOverlay(world.project, '10');
    expect(ov.entries?.sections.flatMap((s) => s.primitives.map((p) => p.id))).toEqual(['new-one']);
    expect(ov.entries?.adrs).toEqual([]);
  });

  it('use the chosen language and fall back to the primary one', async () => {
    write(world.project, `${PL}/features.json`, texts({}));
    const ov = await loadPrOverlay(world.project, '9', 'pl');
    expect(primitiveOf(ov, 'new-one')).toMatchObject({ text: 'nowy tekst', replaces: 'the old way' });
    expect(ov.entries?.fallbackKeys).toContain('section primitives prim new-one replaces');
    expect(ov.entries?.fallbackKeys).not.toContain('section primitives prim new-one');
  });

  it('leave the checked-out map as it was', async () => {
    await loadPrOverlay(world.project, '9');
    const graph = await loadGraph(world.project);
    const ids = graph.sections.flatMap((s) => (s.type === 'primitives' ? s.primitives.map((p) => p.id) : []));
    expect(ids).toEqual(['old-one', 'steady']);
    expect(graph.adrs.map((a) => a.slug)).toEqual(['old-adr']);
    expect(git(world.project, ['status', '--porcelain'])).toBe('');
    expect(git(world.project, ['symbolic-ref', '--short', 'HEAD'])).toBe('main');
  });

  it('are not newer when the branch itself is checked out', async () => {
    git(world.project, ['checkout', '-q', 'feat/entries']);
    expect((await loadPrOverlay(world.project, '9')).entries?.newer).toBe(false);
  });
});

describe('a broken section file on the pull request branch', () => {
  it('is warned about while the rest still loads', async () => {
    baseEntries();
    openBranch(9, 'feat/broken', () => {
      prEntries();
      write(world.project, '.lantern/sections/broken.section', 'lantern-section 1\nno type line\n');
      commitAll('broken');
    });
    const ov = await loadPrOverlay(world.project, '9');
    expect(ov.warnings.join('\n')).toContain('broken.section');
    expect(primitiveOf(ov, 'new-one')?.text).toBe('new text');
    expect(adrOf(ov, 'new-adr')?.title).toBe('new title');
  });
});

describe('a merged pull request and an old checkout', () => {
  it('reads the entries from the merge commit', async () => {
    baseEntries();
    openBranch(9, 'feat/entries');
    const old = git(world.project, ['rev-parse', 'main']);
    expect((await loadGraph(world.project)).prs.map((p) => p.state)).toEqual(['open']);
    mergeNoFf(world.project, 'feat/entries', 9);
    git(world.project, ['push', '-q', 'origin', 'main']);
    git(world.project, ['checkout', '-q', '-b', 'elsewhere', old]);
    expect((await loadGraph(world.project)).prs.map((p) => `${p.id} ${p.state}`)).toEqual(['9 merged']);
    const ov = await loadPrOverlay(world.project, '9');
    expect(ov.nodes).toEqual([]);
    expect(ov.entries?.newer).toBe(true);
    expect(primitiveOf(ov, 'new-one')?.text).toBe('new text');
    git(world.project, ['checkout', '-q', 'main']);
    expect((await loadPrOverlay(world.project, '9')).entries?.newer).toBe(false);
  });

  it('has no entries when its commits are not here', async () => {
    baseEntries();
    write(world.project, '.lantern/prs/9.pr', prRecord({ id: 9, branch: 'feat/lost', head: 'd'.repeat(40), files: ['#primitive added new-one', '+ src/new.ts'] }));
    commitAll('record');
    git(world.project, ['commit', '-q', '--allow-empty', '-m', 'Merged in feat/lost (pull request #9)']);
    git(world.project, ['push', '-q', 'origin', 'main']);
    const ov = await loadPrOverlay(world.project, '9');
    expect(ov.entries?.sections ?? []).toEqual([]);
    expect(ov.warnings).toEqual([]);
  });
});

describe('a pull request merged without a merge commit', () => {
  const squash = () => squashMerge(world.project, 'feat/entries', 9);
  const forward = () => {
    git(world.project, ['checkout', '-q', 'main']);
    git(world.project, ['merge', '-q', '--ff-only', 'feat/entries']);
  };

  it.each([
    ['squashed', squash, false],
    ['fast-forwarded', forward, false],
    ['squashed, its branch deleted', squash, true],
  ])('%s: has its entries, and is newer only while the checkout does not hold it', async (_name, merge, deleted) => {
    baseEntries();
    const { project } = world;
    openBranch(9, 'feat/entries');
    const old = git(project, ['rev-parse', 'main']);
    const apply = hostStatus.apply;
    vi.spyOn(hostStatus, 'apply').mockImplementation((root, prs) => ({ ...apply(root, prs), prs: prs.map((p) => ({ ...p, state: 'merged' as const })) }));
    await loadGraph(project);
    merge();
    git(project, ['push', '-q', 'origin', 'main']);
    if (deleted) git(project, ['push', '-q', 'origin', '--delete', 'feat/entries']);
    expect((await loadPrOverlay(project, '9')).entries?.newer).toBe(false);
    git(project, ['checkout', '-q', '-b', 'elsewhere', old]);
    const behind = await loadPrOverlay(project, '9');
    expect(behind.entries?.newer).toBe(true);
    expect(primitiveOf(behind, 'new-one')?.text).toBe('new text');
    expect(primitiveOf(behind, 'old-one')?.text).toBe('expanded text');
  });
});

describe('a map edit on the branch after its record', () => {
  it.each([
    ['squashed', (root: string) => squashMerge(root, 'feat/entries', 9)],
    ['fast-forwarded', (root: string) => git(root, ['checkout', '-q', 'main']) && git(root, ['merge', '-q', '--ff-only', 'feat/entries'])],
  ])('%s: shows the text the branch ended with', async (_name, merge) => {
    baseEntries();
    const { project } = world;
    openBranch(9, 'feat/entries');
    const old = git(project, ['rev-parse', 'main']);
    git(project, ['checkout', '-q', 'feat/entries']);
    commitFile(project, `${EN}/sections/primitives.json`, texts({ 'group core': 'Core rules', 'prim new-one': 'final text' }), 'exact texts');
    git(project, ['push', '-q', 'origin', 'feat/entries']);
    git(project, ['checkout', '-q', 'main']);
    const apply = hostStatus.apply;
    vi.spyOn(hostStatus, 'apply').mockImplementation((root, prs) => ({ ...apply(root, prs), prs: prs.map((p) => ({ ...p, state: 'merged' as const })) }));
    await loadGraph(project);
    merge(project);
    git(project, ['push', '-q', 'origin', 'main']);
    git(project, ['checkout', '-q', '-b', 'elsewhere', old]);
    const ov = await loadPrOverlay(project, '9');
    expect(primitiveOf(ov, 'new-one')?.text).toBe('final text');
  });
});

describe('the citations of a pull request whose commits are only partly here', () => {
  it('are inactive when the file reader cannot read the pull request', async () => {
    baseEntries();
    const { project } = world;
    openBranch(9, 'feat/entries');
    squashMerge(project, 'feat/entries', 9);
    git(project, ['push', '-q', 'origin', 'main']);
    const apply = hostStatus.apply;
    vi.spyOn(hostStatus, 'apply').mockImplementation((root, prs) => ({ ...apply(root, prs), prs: prs.map((p) => ({ ...p, state: 'merged' as const, head: p.head })) }));
    const fresh = `${world.dir}/fresh`;
    git(world.dir, ['clone', '-q', '--single-branch', '--branch', 'main', `file://${world.dir}/origin.git`, fresh]);
    const ov = await loadPrOverlay(fresh, '9');
    expect(primitiveOf(ov, 'new-one')?.cites.map((c) => c.mapped)).toEqual([false, false]);
    expect((await readPrFile(fresh, '9', 'src/new.ts')).ok).toBe(false);
  });
});

describe('a project in a subfolder of the repository', () => {
  it('reads a file of the pull request', async () => {
    const { project } = world;
    branchOff(project, 'feat/sub');
    const head = commitFile(project, 'app/src/x.ts', 'export const x = 1;\n', 'work');
    commitFile(project, 'app/.lantern/prs/9.pr', prRecord({ id: 9, branch: 'feat/sub', head, files: ['+ src/x.ts'] }), 'record');
    git(project, ['push', '-q', 'origin', 'feat/sub']);
    expect(await readPrFile(`${project}/app`, '9', 'src/x.ts')).toMatchObject({ ok: true, text: 'export const x = 1;\n' });
  });
});

describe('a local comparison', () => {
  it('reads the entries from the compared tip', async () => {
    baseEntries();
    const { project } = world;
    branchOff(project, 'feat/local');
    prEntries();
    const head = git(project, ['rev-list', '-1', 'HEAD', '--', '.', ':(exclude).lantern']);
    git(project, ['checkout', '-q', 'main']);
    write(project, '.lantern/local/.gitignore', '*\n');
    write(project, '.lantern/local/feat__local.branch', ['lantern-branch 1', '#branch feat/local', '#base main', '#opened 2026-12-01', `#head ${head}`, ...REFS, '+ src/new.ts', ''].join('\n'));
    const ov = await loadPrOverlay(project, compareId('main', 'feat/local'));
    expect(ov.entries?.newer).toBe(true);
    expect(primitiveOf(ov, 'new-one')?.text).toBe('new text');
    expect(adrOf(ov, 'new-adr')?.doing).toBe('new doing');
  });
});
