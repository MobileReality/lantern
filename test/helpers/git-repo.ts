import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const IDENTITY = ['-c', 'user.name=Tester', '-c', 'user.email=tester@example.com', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main'];

function git(cwd: string, args: string[], date?: string): string {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[name];
  if (date) Object.assign(env, { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
  return execFileSync('git', [...IDENTITY, ...args], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function write(root: string, rel: string, text: string) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function headOf(root: string) {
  const dotGit = path.join(root, '.git');
  try {
    const head = fs.readFileSync(path.join(dotGit, 'HEAD'), 'utf8').trim();
    const ref = /^ref: (.+)$/.exec(head)?.[1];
    if (!ref) return head;
    const sha = fs.readFileSync(path.join(dotGit, ref), 'utf8').trim();
    if (/^[0-9a-f]{40,64}$/.test(sha)) return sha;
  } catch {}
  return git(root, ['rev-parse', 'HEAD']);
}

function commitFile(root: string, rel: string, text: string, message: string, date?: string) {
  write(root, rel, text);
  git(root, ['add', '--', rel]);
  git(root, ['commit', '-q', '-m', message], date);
  return headOf(root);
}

interface PrRecordInput {
  id: number | string;
  branch: string;
  head: string;
  base?: string;
  title?: string;
  opened?: string;
  url?: string;
  files?: string[];
}

function prRecord(p: PrRecordInput) {
  const lines = [
    'lantern-pr 1',
    `# ${p.id}`,
    `#title ${p.title ?? `pr ${p.id}`}`,
    `#url ${p.url ?? `https://example.test/pull-requests/${p.id}`}`,
    `#branch ${p.branch}`,
    `#base ${p.base ?? 'main'}`,
    `#opened ${p.opened ?? '2026-09-30'}`,
    `#head ${p.head}`,
    ...(p.files ?? ['~ src/app.ts']),
  ];
  return `${lines.join('\n')}\n`;
}

function commitRecord(root: string, p: PrRecordInput, date?: string) {
  return commitFile(root, `.lantern/prs/${p.id}.pr`, prRecord(p), `record ${p.id}`, date);
}

function makeTmp(prefix: string) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function removeTmp(dir: string) {
  return fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}

interface World {
  dir: string;
  origin: string;
  project: string;
}

function setRemoteUrl(project: string, url: string) {
  const file = path.join(project, '.git', 'config');
  const quoted = `"${url.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  const next = fs.readFileSync(file, 'utf8').replace(/(\[remote "origin"\][^[]*?\burl = )[^\n]*/, (_, head: string) => `${head}${quoted}`);
  fs.writeFileSync(file, next);
}

function copyWorld(template: World): World {
  const dir = makeTmp('ccm-lantern-prs-');
  fs.cpSync(template.dir, dir, { recursive: true, preserveTimestamps: true });
  const world = { dir, origin: path.join(dir, 'origin.git'), project: path.join(dir, 'project') };
  setRemoteUrl(world.project, world.origin);
  return world;
}

const templates = new Map<string, World>();

const TEMPLATE_DIRS = Symbol.for('ccm.test.templateWorldDirs');

// Vitest workers end without an 'exit' event, so test/setup-template-worlds.ts removes these after each file; this module cannot import vitest because a Playwright spec imports it too.
function templateDirs(): Set<string> {
  const holder = globalThis as unknown as Record<symbol, Set<string> | undefined>;
  const dirs = holder[TEMPLATE_DIRS] ?? new Set<string>();
  holder[TEMPLATE_DIRS] = dirs;
  return dirs;
}

function templateWorld(key: string, build: (world: World) => void): World {
  const known = templates.get(key);
  if (known) return known;
  const world = buildWorld();
  build(world);
  templates.set(key, world);
  templateDirs().add(world.dir);
  return world;
}

const folderTemplates = new Map<string, string>();

function templateFolder(key: string, build: (dir: string) => void): string {
  const known = folderTemplates.get(key);
  if (known) return known;
  const dir = makeTmp('ccm-template-');
  build(dir);
  folderTemplates.set(key, dir);
  templateDirs().add(dir);
  return dir;
}

function copyTemplateFolder(key: string, build: (dir: string) => void, to: string) {
  fs.cpSync(templateFolder(key, build), to, { recursive: true, preserveTimestamps: true });
  return to;
}

function makeWorld(): World {
  return copyWorld(templateWorld('base', () => {}));
}

function makeWorldFrom(key: string, build: (world: World) => void): World {
  return copyWorld(templateWorld(key, build));
}

function buildWorld(): World {
  const dir = makeTmp('ccm-lantern-prs-');
  const origin = path.join(dir, 'origin.git');
  const project = path.join(dir, 'project');
  fs.mkdirSync(origin);
  fs.mkdirSync(project);
  git(origin, ['init', '-q', '--template=', '--bare', '-b', 'main']);
  git(project, ['init', '-q', '--template=', '-b', 'main']);
  git(project, ['remote', 'add', 'origin', origin]);
  commitFile(project, 'src/app.ts', 'export {};\n', 'init');
  commitFile(project, '.lantern/map/src.lantern', 'lantern 1\n# src\n\nsrc/app.ts . service 000000000000 | app entry\n', 'map');
  git(project, ['push', '-q', '-u', 'origin', 'main']);
  return { dir, origin, project };
}

function branchOff(root: string, name: string, from = 'main') {
  git(root, ['checkout', '-q', '-b', name, from]);
}

function mergeNoFf(root: string, branch: string, id: number) {
  git(root, ['checkout', '-q', 'main']);
  git(root, ['merge', '-q', '--no-ff', '-m', `Merged in ${branch} (pull request #${id})`, branch]);
}

function squashMerge(root: string, branch: string, id: number) {
  git(root, ['checkout', '-q', 'main']);
  git(root, ['merge', '-q', '--squash', branch]);
  git(root, ['commit', '-q', '-m', `feat: work ${id} (#${id})`]);
}

export { copyTemplateFolder, git, write, commitFile, commitRecord, prRecord, makeTmp, removeTmp, makeWorld, makeWorldFrom, setRemoteUrl, branchOff, mergeNoFf, squashMerge };
export type { World, PrRecordInput };
