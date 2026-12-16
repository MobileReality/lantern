import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { makeVocabProject, removeVocabProjects, runScript } from './helpers/lantern-vocab-project';

afterEach(removeVocabProjects);

const SKILL = fs.readFileSync(path.join(__dirname, '..', 'skills', 'lantern-adr', 'SKILL.md'), 'utf8');

const OLD_ADR = [
  '# 1. Keep the cache in memory',
  '',
  'Date: 2026-12-01',
  'Status: accepted',
  '',
  '## Decision',
  'The cache lives in memory.',
  '',
  '## Consequences',
  'A restart loses it; an on-disk cache was refused because it needs invalidation.',
  '',
].join('\n');

function projectWithOldAdr() {
  const root = makeVocabProject({ files: [{ path: 'src/a.ts', feature: 'map-setup' }], features: ['map-setup'] });
  fs.mkdirSync(path.join(root, 'docs', 'adr'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'adr', '0001-x.md'), OLD_ADR);
  return root;
}

function importAdr(root: string, texts: Record<string, string>) {
  fs.mkdirSync(path.join(root, '.lantern', 'adr'), { recursive: true });
  fs.writeFileSync(
    path.join(root, '.lantern', 'adr', 'x.adr'),
    'lantern-adr 1\n# x\n#opened 2026-12-01\n#status accepted\nfeature map-setup\nfile src/a.ts\n',
  );
  fs.mkdirSync(path.join(root, '.lantern', 'lang', 'en', 'adr'), { recursive: true });
  fs.writeFileSync(path.join(root, '.lantern', 'lang', 'en', 'adr', 'x.json'), `${JSON.stringify({ text: texts })}\n`);
  fs.rmSync(path.join(root, 'docs', 'adr'), { recursive: true, force: true });
  return runScript('validate.mjs', [root, '--settled']);
}

describe('the lantern-adr import procedure', () => {
  it('prescribes the steps the test follows', () => {
    for (const step of ['docs/adr/NNNN-slug.md', '.lantern/adr/<slug>.adr', 'validate.mjs . --settled', 'git rm -r <folder>', '#status superseded <new-slug>']) {
      expect(SKILL, step).toContain(step);
    }
  });

  it('passes validate.mjs --settled with the .adr and texts it prescribes', () => {
    const root = projectWithOldAdr();
    const result = importAdr(root, {
      title: 'Cache in memory',
      doing: 'The cache lives in memory.',
      why: 'A restart loses it, which is cheaper than invalidating an on-disk cache.',
      'not-doing': 'An on-disk cache.',
    });
    expect(result.out).toContain('adr x (accepted): features 1, files 1 — OK');
    expect(result.status).toBe(0);
    expect(fs.existsSync(path.join(root, 'docs', 'adr'))).toBe(false);
  });

  it('fails when the .adr leaves out its why text', () => {
    const root = projectWithOldAdr();
    const result = importAdr(root, { title: 'Cache in memory', doing: 'The cache lives in memory.' });
    expect(result.status).toBe(1);
    expect(result.out).toContain('no en text for "why"');
  });
});
