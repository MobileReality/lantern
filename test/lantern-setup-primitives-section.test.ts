import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { makeVocabProject, removeVocabProjects, runScript } from './helpers/lantern-vocab-project';

afterEach(removeVocabProjects);

function validate(section: string, texts: Record<string, string>) {
  const root = makeVocabProject({ files: [{ path: 'src/a.ts' }] });
  const write = (rel: string, content: string) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), content);
  };
  write('.lantern/sections/primitives.section', `lantern-section 1\n# primitives\n${section}\n`);
  write('.lantern/lang/en/sections/primitives.json', `${JSON.stringify({ text: texts })}\n`);
  return runScript('validate.mjs', [root]);
}

describe('validate.mjs primitives section', () => {
  it('accepts a primitive and a non-primitive that cite a mapped file and carry their texts', () => {
    const result = validate('prim shout @ src/a.ts#name\nnotprim whisper @ src/a.ts', {
      'prim shout': 'when a job needs loud output',
      'prim shout replaces': 'hand-rolled uppercase helpers',
      'notprim whisper': 'a single call site, nothing to compose',
    });
    expect(result.out).toContain('section primitives (primitives): prim 1, notprim 1');
    expect(result.status).toBe(0);
  });

  it('fails a primitive that cites no file', () => {
    const result = validate('prim shout', { 'prim shout': 'when a job needs loud output' });
    expect(result.status).toBe(1);
    expect(result.out).toContain('"prim" cites no file');
  });

  it('fails a primitive with no when-to-use text', () => {
    const result = validate('prim shout @ src/a.ts', {});
    expect(result.status).toBe(1);
    expect(result.out).toContain('no en text for "prim shout"');
  });

  it('fails a non-primitive with no reason and a symbol the file does not hold', () => {
    const result = validate('notprim whisper @ src/a.ts#missing', {});
    expect(result.status).toBe(1);
    expect(result.out).toContain('no en text for "notprim whisper"');
    expect(result.out).toContain('symbol "missing" not found in src/a.ts');
  });
});
