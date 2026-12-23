import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { hashContent } from '../skills/lantern-setup/scripts/lib.mjs';
import { makeVocabProject, removeVocabProjects, runScript } from './helpers/lantern-vocab-project';

afterEach(removeVocabProjects);

const IDEMPOTENCY = 'src/common/idempotency.ts';
const SOURCE = 'export function claimOnce(key: string) {\n  return key;\n}\n';

const OLD_PRIMITIVES = [
  '# Primitives',
  '',
  '## claimOnce(key)',
  '`src/common/idempotency.ts`. Use for anything that must happen once. Replaces check-then-insert.',
  '',
].join('\n');

const OLD_ADR = [
  '# 1. Claim work once',
  '',
  'Status: accepted',
  '',
  'We claim work through one helper. Check-then-insert races across replicas.',
  '',
].join('\n');

const OLD_ROUTES = ['Before changing code, read `docs/primitives.md`.', 'Decisions live in `docs/adr/`.', ''].join('\n');
const NEW_ROUTES = [
  'Primitives: `.lantern/sections/primitives.section` (`node <skills>/lantern-setup/scripts/decisions.mjs --file <path>` finds what covers a file).',
  'Decisions: `.lantern/adr/` (`node <skills>/lantern-setup/scripts/decisions.mjs --file <path>`).',
  '',
].join('\n');

const PRIMITIVES_SECTION = [
  'lantern-section 1',
  '# primitives',
  '',
  'prim claim-once @ src/common/idempotency.ts#claimOnce',
  '',
].join('\n');

const PRIMITIVES_TEXTS = {
  'prim claim-once': 'Use for anything that must happen once. Not check-then-insert.',
  'prim claim-once replaces': 'check-then-insert guards',
};

const ADR_FILE = [
  'lantern-adr 1',
  '# claim-work-once',
  '#opened 2026-12-15',
  '#status accepted',
  'file src/common/idempotency.ts#claimOnce',
  '',
].join('\n');

const ADR_TEXTS = {
  title: 'Claim work through one helper',
  doing: 'Anything that must happen once goes through claimOnce.',
  why: 'Check-then-insert races across replicas.',
};

function write(root: string, rel: string, content: string) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), content);
}

function makeProject() {
  const root = makeVocabProject({ files: [{ path: IDEMPOTENCY }] });
  const mapRel = '.lantern/map/src/common.lantern';
  const stale = hashContent(Buffer.from(`export const name = '${IDEMPOTENCY}';\n`));
  write(root, IDEMPOTENCY, SOURCE);
  write(root, mapRel, fs.readFileSync(path.join(root, mapRel), 'utf8').replace(stale, hashContent(Buffer.from(SOURCE))));
  write(root, 'docs/primitives.md', OLD_PRIMITIVES);
  write(root, 'docs/adr/0001-claim-work-once.md', OLD_ADR);
  write(root, 'CLAUDE.md', OLD_ROUTES);
  write(root, '.lantern/ignore', 'CLAUDE.md\n');
  return root;
}

function found(root: string) {
  return JSON.parse(runScript('legacy-decisions.mjs', [root, '--json']).stdout);
}

function importPrimitives(root: string) {
  write(root, '.lantern/sections/primitives.section', PRIMITIVES_SECTION);
  write(root, '.lantern/lang/en/sections/primitives.json', `${JSON.stringify({ text: PRIMITIVES_TEXTS })}\n`);
  fs.rmSync(path.join(root, 'docs/primitives.md'));
}

function importAdr(root: string) {
  write(root, '.lantern/adr/claim-work-once.adr', ADR_FILE);
  write(root, '.lantern/lang/en/adr/claim-work-once.json', `${JSON.stringify({ text: ADR_TEXTS })}\n`);
  fs.rmSync(path.join(root, 'docs/adr'), { recursive: true });
}

describe('legacy-decisions.mjs', () => {
  it('finds the primitives document, the ADR folder and the lines that route to them', () => {
    const result = found(makeProject());

    expect(result.primitives).toMatchObject({ path: 'docs/primitives.md', hasSection: false, pending: true });
    expect(result.adrs.pending).toBe(true);
    expect(result.adrs.folders).toEqual([{ folder: 'docs/adr', files: ['docs/adr/0001-claim-work-once.md'] }]);
    expect(result.routes.map((route: { line: number }) => route.line)).toEqual([1, 2]);
  });

  it('prints what it found for the person reading the setup run', () => {
    const out = runScript('legacy-decisions.mjs', [makeProject()]).out;

    expect(out).toContain('primitives: docs/primitives.md');
    expect(out).toContain('adr: docs/adr (1 file)');
    expect(out).toContain('route: CLAUDE.md:2');
  });

  it('follows the path the instruction file routes primitives to', () => {
    const root = makeProject();
    fs.renameSync(path.join(root, 'docs/primitives.md'), path.join(root, 'docs/our-primitives.md'));
    write(root, 'CLAUDE.md', 'Primitives are documented in `docs/our-primitives.md`.\n');

    expect(found(root).primitives).toMatchObject({ path: 'docs/our-primitives.md', routedFrom: 'CLAUDE.md:1', pending: true });
  });

  it('never offers a skill file or a file outside docs as the primitives document', () => {
    const root = makeProject();
    fs.rmSync(path.join(root, 'docs/primitives.md'));
    write(root, '.claude/skills/lantern-primitives/SKILL.md', '# skill\n');
    write(root, 'skills/lantern-primitives/SKILL.md', '# skill\n');
    write(root, 'docs/skills/primitives.md', '# skill notes\n');
    write(root, 'README.md', '# readme\n');
    write(
      root,
      'CLAUDE.md',
      [
        'Record primitives with `.claude/skills/lantern-primitives/SKILL.md`.',
        'Primitives skill: `skills/lantern-primitives/SKILL.md`.',
        'Primitives notes: `docs/skills/primitives.md`.',
        'Primitives overview: README.md.',
        '',
      ].join('\n'),
    );

    expect(found(root).primitives).toMatchObject({ path: null, pending: false });
  });

  it('never offers a file of the ADR folder or a general docs file as the primitives document', () => {
    const root = makeProject();
    fs.rmSync(path.join(root, 'docs/primitives.md'));
    write(root, 'docs/adr/0003-primitives.md', OLD_ADR);
    write(root, 'docs/architecture.md', '# architecture\n');
    write(root, 'CLAUDE.md', 'Why we compose primitives: `docs/adr/0003-primitives.md`.\nPrimitive types are explained in docs/architecture.md.\n');

    const result = found(root);
    expect(result.primitives).toMatchObject({ path: null, pending: false });
    expect(result.adrs.folders[0].files).toContain('docs/adr/0003-primitives.md');
  });

  it('lists a route written with a leading ./ and not a file that merely starts with the folder name', () => {
    const root = makeProject();
    write(root, 'CLAUDE.md', 'Decisions: `./docs/adr/`.\nSee docs/adr.md for the story.\n');

    expect(found(root).routes.map((route: { line: number }) => route.line)).toEqual([1]);
  });

  it('takes a folder by its exact name and finds docs/decisions', () => {
    const root = makeProject();
    fs.renameSync(path.join(root, 'docs/adr'), path.join(root, 'docs/decisions'));
    write(root, 'docs/adr-archive/0001-old.md', '# old\n');
    write(root, 'CLAUDE.md', 'Old decisions: `docs/adr-archive/`.\nDecisions: `docs/decisions/`.\n');

    const result = found(root);
    expect(result.adrs.folders.map((entry: { folder: string }) => entry.folder)).toEqual(['docs/decisions']);
    expect(result.routes.map((route: { line: number }) => route.line)).toEqual([2]);
  });

  it('does not report a line that points at a folder outside the project', () => {
    const root = makeProject();
    write(root, 'CLAUDE.md', 'Shared decisions: `../docs/adr/`.\nDecisions: `docs/adr/`.\n');
    write(root, 'AGENTS.md', 'Upstream: ../docs/adr and ../../docs/adr/0001.md\n');

    expect(found(root).routes.map((route: { file: string; line: number }) => `${route.file}:${route.line}`)).toEqual(['CLAUDE.md:2']);
  });

  it('reports the ADR folder under its name on disk', () => {
    const root = makeProject();
    fs.renameSync(path.join(root, 'docs/adr'), path.join(root, 'docs/ADR-tmp'));
    fs.renameSync(path.join(root, 'docs/ADR-tmp'), path.join(root, 'docs/ADR'));
    write(root, 'CLAUDE.md', 'Decisions live in `docs/ADR/`.\n');

    const result = found(root);
    expect(result.adrs.folders).toEqual([{ folder: 'docs/ADR', files: ['docs/ADR/0001-claim-work-once.md'] }]);
    expect(result.routes.map((route: { line: number }) => route.line)).toEqual([1]);
    expect(runScript('legacy-decisions.mjs', [root]).out).toContain('adr: docs/ADR (1 file)');
  });

  it('drops the routes to a primitives document the map already holds', () => {
    const root = makeProject();
    importPrimitives(root);
    write(root, 'docs/primitives.md', OLD_PRIMITIVES);

    const result = found(root);
    expect(result.primitives.pending).toBe(false);
    expect(result.routes.map((route: { line: number }) => route.line)).toEqual([2]);
  });

  it('migrates a project with both: the map holds them, the old files are gone, CLAUDE.md points at .lantern/', () => {
    const root = makeProject();
    expect(runScript('validate.mjs', [root, '--settled']).status).toBe(0);

    importPrimitives(root);
    expect(found(root).primitives).toMatchObject({ hasSection: true, pending: false });
    importAdr(root);
    write(root, 'CLAUDE.md', NEW_ROUTES);

    const validated = runScript('validate.mjs', [root, '--settled']);
    expect(validated.out).toContain('prim 1');
    expect(validated.status).toBe(0);
    expect(fs.existsSync(path.join(root, 'docs/primitives.md'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'docs/adr'))).toBe(false);
    expect(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8')).not.toContain('docs/');
    expect(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8')).toContain('.lantern/adr/');

    const after = found(root);
    expect(after.primitives.pending).toBe(false);
    expect(after.adrs.pending).toBe(false);
    expect(after.routes).toEqual([]);
    expect(runScript('legacy-decisions.mjs', [root]).out).toContain('nothing to migrate');

    const decided = runScript('decisions.mjs', ['--file', IDEMPOTENCY, '--root', root]).out;
    expect(decided).toContain('primitive claim-once');
    expect(decided).toContain('adr claim-work-once');
  });

  it('stops where there is no map to import into', () => {
    const root = makeProject();
    fs.rmSync(path.join(root, '.lantern/map'), { recursive: true });

    expect(runScript('legacy-decisions.mjs', [root]).status).toBe(2);
  });
});
