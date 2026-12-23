import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUNDLE_SKILLS, installBundle } from '../scripts/lantern-bundle.mjs';

const SKILLS = path.join(__dirname, '..', 'skills');
const GENERIC_SKILLS = ['lantern-commit', 'lantern-local-loop', 'lantern-no-comments', 'lantern-code-reviewer'];
const PLANNING_SKILLS = ['lantern-plan', 'lantern-plan-impact', 'lantern-plan-stages', 'lantern-plan-review', 'lantern-plan-handoff'];
const INTEGRATION_SKILLS = ['lantern-jira', 'lantern-bitbucket', 'lantern-github'];
const PRIMITIVES_SKILLS = ['lantern-primitives', 'lantern-adr'];
const SKILL_LINKER = /skill[- ]?linker/i;
const LEAVING_LINK = /\]\(\.\.\//;
const SKILL_LINKER_ALLOWED = (rel: string) => rel.startsWith('lantern-delegate/');

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return files(p);
    return d.isFile() && d.name !== '.DS_Store' ? [p] : [];
  });
}

const genericFiles = () => GENERIC_SKILLS.flatMap((name) => files(path.join(SKILLS, name)));
const offending = (list: string[], pattern: RegExp) => list.filter((f) => pattern.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(SKILLS, f).split(path.sep).join('/'));

describe('bundled skills stand alone', () => {
  it('ships the Lantern skills, the planning skills, the generic ones and the integration skills', () => {
    expect(BUNDLE_SKILLS.map((s) => s.name)).toEqual(['lantern-setup', 'lantern-sync', 'lantern-delegate', 'lantern-delegate-complex', ...PLANNING_SKILLS, ...GENERIC_SKILLS, ...INTEGRATION_SKILLS, ...PRIMITIVES_SKILLS]);
  });

  it('has a folder under skills/ for each bundled skill and for nothing else', () => {
    const folders = fs.readdirSync(SKILLS, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    expect(folders.sort()).toEqual(BUNDLE_SKILLS.map((s: { name: string }) => s.name).sort());
  });

  it('keeps every planning skill a folder of its own with a SKILL.md named after it', () => {
    for (const name of PLANNING_SKILLS) {
      const text = fs.readFileSync(path.join(SKILLS, name, 'SKILL.md'), 'utf8');
      expect(text, name).toMatch(new RegExp(`^---\\nname: ${name}\\ndescription: .+\\n---\\n`));
    }
  });

  it('has no relative link that leaves the bundle', () => {
    expect(offending(genericFiles(), LEAVING_LINK)).toEqual([]);
  });

  it('mentions the skill linker only in lantern-delegate', () => {
    const all = BUNDLE_SKILLS.flatMap(({ name }) => files(path.join(SKILLS, name)));
    expect(offending(all, SKILL_LINKER).filter((rel) => !SKILL_LINKER_ALLOWED(rel))).toEqual([]);
  });

  it('keeps lantern-local-loop/scripts/loop.sh executable', () => {
    const entry = execFileSync('git', ['ls-files', '--stage', '--', 'skills/lantern-local-loop/scripts/loop.sh'], { cwd: path.join(SKILLS, '..'), encoding: 'utf8' });
    expect(entry).toMatch(/^100755 /);
  });
});

describe('the Codex set stands alone', () => {
  const GUIDES = ['lantern-setup', 'lantern-sync', 'lantern-delegate'].map((name) => `${name}/references/codex.md`);
  const DOCS = [...PRIMITIVES_SKILLS.map((name) => `${name}/SKILL.md`), ...GUIDES];
  const REFERENCE = /(?:\$[LS]\/|<[\w -]+>\/|(?:\.\.\/)?lantern-[a-z-]+\/)?(?:[\w-]+\/)*[\w-]+\.(?:mjs|md|json|sh)\b/g;
  const FOLDER_PREFIX = /^(?:\.\.\/)?(lantern-[a-z-]+)\/(.+)$/;
  const PROJECT_PATH = /^(?:<primary>|\.lantern|\.ai|docs|\.?github)\/|^(?:CLAUDE|AGENTS|GEMINI)\.md$|^package\.json$/;

  let project: string;
  let installed: string;

  beforeAll(() => {
    project = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-set-'));
    installBundle({ project, root: SKILLS, home: path.join(project, 'home'), provider: 'codex' });
    installed = path.join(project, '.agents', 'skills');
  });

  afterAll(() => {
    fs.rmSync(project, { recursive: true, force: true });
  });

  const installedFiles = () => files(installed).map((file) => path.relative(installed, file).split(path.sep).join('/'));
  const read = (doc: string) => fs.readFileSync(path.join(installed, doc), 'utf8');

  const isShipped = (doc: string, reference: string, shipped: string[]) => {
    const own = doc.split('/')[0];
    const clean = reference.replace(/^\$L\//, 'lantern-setup/').replace(/^\$S\//, `${own}/`).replace(/^<[\w -]+>\//, '');
    const prefixed = FOLDER_PREFIX.exec(clean);
    if (prefixed) return shipped.includes(`${prefixed[1]}/${prefixed[2]}`);
    return shipped.some((file) => file === `${own}/${clean}` || file.endsWith(`/${clean}`));
  };

  it.each(DOCS)('%s names only scripts and references the Codex set installs', (doc) => {
    const shipped = installedFiles();
    const references = [...new Set(read(doc).match(REFERENCE) ?? [])].filter((ref) => !PROJECT_PATH.test(ref));
    expect(references.filter((ref) => !isShipped(doc, ref, shipped))).toEqual([]);
  });

  it.each(DOCS)('%s names no bundled skill that Codex does not get', (doc) => {
    const text = read(doc);
    const absent = BUNDLE_SKILLS.map((s: { name: string }) => s.name).filter((name: string) => !fs.existsSync(path.join(installed, name)));
    expect(absent.filter((name: string) => new RegExp(`\\b${name}(?![a-z-])`).test(text))).toEqual([]);
  });

  it.each([
    ['lantern-setup', ['legacy-decisions.mjs', 'lantern-primitives', 'lantern-adr']],
    ['lantern-delegate', ['decisions.mjs', 'lantern-primitives', 'lantern-adr']],
    ['lantern-sync', ['--primitive', '--adr', 'lantern-primitives', 'lantern-adr']],
  ])('the Codex guide of %s says when to use primitives and ADRs', (name, words) => {
    const text = read(`${name}/references/codex.md`);
    for (const word of words) expect(text, word).toContain(word);
  });

  it('keeps an app-started Codex Set up or Refresh from importing, whatever its sandbox allows', () => {
    const text = read('lantern-setup/references/codex.md');
    expect(text).toContain('A Set up or Refresh run that Lantern started writes nothing here, whatever its sandbox allows');
    expect(text).not.toMatch(/may only run `node` scripts writes nothing/);
  });

  it.each(PRIMITIVES_SKILLS)('%s does not assume CLAUDE.md is the only instruction file', (name) => {
    const lines = read(`${name}/SKILL.md`).split('\n').filter((line) => line.includes('CLAUDE.md'));
    expect(lines.filter((line) => !line.includes('AGENTS.md'))).toEqual([]);
  });
});
