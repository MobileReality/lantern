import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { makeVocabProject, removeVocabProjects, runScript } from './helpers/lantern-vocab-project';

afterEach(removeVocabProjects);

interface Adr {
  body?: string;
  texts?: Record<string, string>;
}

const FULL_TEXTS = { title: 'Keep ADRs in files', doing: 'one file per decision', why: 'agents read files, not chats' };
const HEADER = 'lantern-adr 1\n# keep-adrs';
const VALID_BODY = `${HEADER}\n#opened 2026-12-15\n#status accepted\nfeature map-setup\nfile src/a.ts#name\n`;

function validate(adrs: Record<string, Adr>) {
  const root = makeVocabProject({ files: [{ path: 'src/a.ts' }], features: ['map-setup'] });
  const write = (rel: string, content: string) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), content);
  };
  for (const [slug, adr] of Object.entries(adrs)) {
    write(`.lantern/adr/${slug}.adr`, adr.body ?? VALID_BODY);
    write(`.lantern/lang/en/adr/${slug}.json`, `${JSON.stringify({ text: adr.texts ?? FULL_TEXTS })}\n`);
  }
  return runScript('validate.mjs', [root]);
}

describe('validate.mjs ADR files', () => {
  it('has nothing to check without an adr folder', () => {
    const root = makeVocabProject({ files: [{ path: 'src/a.ts' }] });
    const result = runScript('validate.mjs', [root]);
    expect(result.status).toBe(0);
    expect(result.out).not.toContain('adr ');
  });

  it('keeps the map texts of a source folder named adr', () => {
    const root = makeVocabProject({ files: [{ path: 'src/a.ts' }, { path: 'adr/tools/gen.ts' }] });
    const result = runScript('validate.mjs', [root]);
    expect(result.out).not.toContain('orphan file');
    expect(result.out).not.toContain('no en text');
    expect(result.status).toBe(0);
  });

  it('accepts an ADR with its links and texts', () => {
    const result = validate({ 'keep-adrs': { texts: { ...FULL_TEXTS, 'not-doing': 'a numbered folder', revisit: 'when ADRs outgrow files' } } });
    expect(result.out).toContain('adr keep-adrs (accepted): features 1, files 1 — OK');
    expect(result.out).not.toContain('orphan');
    expect(result.status).toBe(0);
  });

  it('accepts a superseded ADR that names an existing one', () => {
    const result = validate({
      'keep-adrs': { body: `${HEADER}\n#opened 2026-12-15\n#status superseded files-or-chat\n` },
      'files-or-chat': { body: 'lantern-adr 1\n# files-or-chat\n#opened 2026-12-16\n#status accepted\n' },
    });
    expect(result.out).toContain('adr keep-adrs (superseded)');
    expect(result.status).toBe(0);
  });

  it('fails a superseded ADR with no target', () => {
    const result = validate({ 'keep-adrs': { body: `${HEADER}\n#opened 2026-12-15\n#status superseded\n` } });
    expect(result.status).toBe(1);
    expect(result.out).toContain('takes the slug of the ADR that replaces it');
  });

  it('fails a superseded ADR whose target does not exist', () => {
    const result = validate({ 'keep-adrs': { body: `${HEADER}\n#opened 2026-12-15\n#status superseded nowhere\n` } });
    expect(result.status).toBe(1);
    expect(result.out).toContain('superseded by "nowhere", which is not an ADR');
  });

  it('fails an ADR with no why text', () => {
    const result = validate({ 'keep-adrs': { texts: { title: 'Keep ADRs in files', doing: 'one file per decision' } } });
    expect(result.status).toBe(1);
    expect(result.out).toContain('no en text for "why"');
  });

  it('fails an unknown feature and an unmapped file', () => {
    const body = `${VALID_BODY}feature nowhere-feature\nfile src/missing.ts\n`;
    const result = validate({ 'keep-adrs': { body } });
    expect(result.status).toBe(1);
    expect(result.out).toContain('unknown feature "nowhere-feature"');
    expect(result.out).toContain('cites src/missing.ts, which is not a mapped file');
  });

  it('fails a title that differs from the file name, a bad status and a bad date', () => {
    const result = validate({ 'keep-adrs': { body: 'lantern-adr 1\n# other-name\n#opened 2026-13-40\n#status maybe\n' } });
    expect(result.status).toBe(1);
    expect(result.out).toContain('second line must be "# keep-adrs"');
    expect(result.out).toContain('"#opened" takes a date');
    expect(result.out).toContain('status "maybe" must be one of');
  });
});
