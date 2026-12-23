import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { hashContent } from '../skills/lantern-setup/scripts/lib.mjs';
import { makeVocabProject, removeVocabProjects, runScript } from './helpers/lantern-vocab-project';

afterEach(removeVocabProjects);

const SKILL = fs.readFileSync(path.join(__dirname, '..', 'skills', 'lantern-primitives', 'SKILL.md'), 'utf8');

const IDEMPOTENCY = 'src/common/idempotency.ts';
const USE_RESOURCE = 'src/hooks/useResource.ts';
const SOURCES: Record<string, string> = {
  [IDEMPOTENCY]: 'export function claimOnce(key: string) {\n  return key;\n}\n',
  [USE_RESOURCE]: 'export function useResource() {\n  return null;\n}\n',
  'src/common/retry.ts': 'export function retryJob() {\n  return null;\n}\n',
  'src/db/bulkImport.ts': 'export function bulkImport() {\n  return null;\n}\n',
};

const OLD_PRIMITIVES = [
  '# Primitives',
  '',
  '## claimOnce(key)',
  '`src/common/idempotency.ts`. Use for anything that must happen once. Replaces check-then-insert.',
  '',
  '## Named, but not primitives',
  '`src/hooks/useResource.ts`: a template wrapper around fetch with no callers.',
  '',
].join('\n');

function block(language: string) {
  const match = SKILL.match(new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\`\`\``));
  if (!match) throw new Error(`SKILL.md has no ${language} block`);
  return match[1];
}

function write(root: string, rel: string, content: string) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), content);
}

function makeProject() {
  const root = makeVocabProject({ files: Object.keys(SOURCES).map((p) => ({ path: p })) });
  for (const [rel, source] of Object.entries(SOURCES)) {
    const mapRel = `.lantern/map/${path.posix.dirname(rel)}.lantern`;
    const stale = hashContent(Buffer.from(`export const name = '${rel}';\n`));
    const map = fs.readFileSync(path.join(root, mapRel), 'utf8');
    write(root, rel, source);
    write(root, mapRel, map.replace(stale, hashContent(Buffer.from(source))));
  }
  write(root, 'docs/primitives.md', OLD_PRIMITIVES);
  write(root, 'CLAUDE.md', 'Before changing code, read `docs/primitives.md`.\n');
  write(root, '.lantern/ignore', 'CLAUDE.md\n');
  return root;
}

function importSection(root: string, texts: Record<string, string> = JSON.parse(block('json')).text) {
  write(root, '.lantern/sections/primitives.section', block('section'));
  write(root, '.lantern/lang/en/sections/primitives.json', `${JSON.stringify({ text: texts })}\n`);
}

describe('the import procedure of lantern-primitives', () => {
  it('writes a section that validate.mjs --settled accepts and decisions.mjs finds', () => {
    const root = makeProject();
    expect(runScript('validate.mjs', [root, '--settled']).status).toBe(0);

    importSection(root);

    const validated = runScript('validate.mjs', [root, '--settled']);
    expect(validated.out).toContain('section primitives (primitives): group 2, prim 3, notprim 1');
    expect(validated.status).toBe(0);
    expect(validated.out).not.toContain('has no group');

    const found = runScript('decisions.mjs', ['--file', IDEMPOTENCY, '--root', root]);
    expect(found.status).toBe(0);
    expect(found.out).toContain('primitive claim-once');
    expect(found.out).toContain('importance: core; group: Background jobs');
    expect(runScript('decisions.mjs', ['--file', 'src/db/bulkImport.ts', '--root', root]).out).toContain('importance: niche; group: Data and storage');
    expect(runScript('decisions.mjs', ['--file', USE_RESOURCE, '--root', root]).out).toContain('use-resource — named, but not a primitive');
  });

  it('fails when the prim text is left out', () => {
    const root = makeProject();
    const { 'prim claim-once': _dropped, ...texts } = JSON.parse(block('json')).text;
    importSection(root, texts);

    const result = runScript('validate.mjs', [root, '--settled']);
    expect(result.status).toBe(1);
    expect(result.out).toContain('no en text for "prim claim-once"');
  });

  it('fails an entry that cites a symbol its file does not hold', () => {
    const root = makeProject();
    write(root, USE_RESOURCE, 'export const other = 1;\n');
    importSection(root);

    expect(runScript('validate.mjs', [root]).out).toContain('symbol "useResource" not found');
  });
});
