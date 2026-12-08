import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readPrFacts, readRegisteredPrFacts } from '../src/main/lantern-facts';
import { parseFacts } from '../src/main/lantern-facts-parse';

const FIXTURES = path.join(__dirname, 'fixtures');
const fixture = (id: string) => fs.readFileSync(path.join(FIXTURES, `${id}.facts`), 'utf8');
const COUNTS: Record<string, number> = { '109': 12, '117': 11, '138': 18 };
const made: string[] = [];

function projectWith(id: string, text: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-facts-'));
  made.push(root);
  fs.mkdirSync(path.join(root, '.lantern', 'prs'), { recursive: true });
  fs.writeFileSync(path.join(root, '.lantern', 'prs', `${id}.facts`), text);
  return root;
}

afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('the .facts parser', () => {
  it.each(Object.entries(COUNTS))('reads %s.facts as %i facts', (id, count) => {
    const res = parseFacts(fixture(id));
    expect(res.error).toBeNull();
    expect(res.doc?.facts).toHaveLength(count);
    expect(res.doc?.id).toBe(id);
  });

  it('carries the meta, the flags and the anchors of a fact', () => {
    const doc = parseFacts(fixture('117')).doc;
    expect(doc?.title).toBe('Scroll the PR chip strip by dragging or with the wheel');
    expect(doc?.branch).toBe('feat/pr-strip-drag-scroll');
    const threshold = doc?.facts.find((f) => f.id === 'drag.threshold');
    expect(threshold).toMatchObject({ change: '+', block: 'rules', reason: 'decision', decided: 'agent', scope: 'app', partial: true, decidedGuess: false });
    expect(threshold?.gap).toContain('1–4 px');
    expect(threshold?.anchors).toEqual([
      { role: 'code', path: 'src/renderer/lib/dragscroll.ts', symbol: 'DRAG_THRESHOLD' },
      { role: 'test', path: 'test/lantern-pr-strip-drag.test.ts', symbol: '"still opens the chip on a click without movement"' },
    ]);
  });

  it('keeps ceremony groups out of the facts', () => {
    const doc = parseFacts(fixture('117')).doc;
    expect(doc?.facts.some((f) => f.id.startsWith('ceremony'))).toBe(false);
  });

  it('reads a guessed decider with its question mark', () => {
    const text = 'lantern-facts 1\n# 1\nfact + a.b rules domain agent? app\n#say Does the thing.\n@ src/a.ts#a\n';
    expect(parseFacts(text).doc?.facts[0]).toMatchObject({ decided: 'agent', decidedGuess: true });
  });

  it.each([
    ['a wrong first line', 'not-facts\n', 'first line must be'],
    ['an unknown block', 'lantern-facts 1\nfact + a.b nope domain agent app\n#say x\n@ src/a.ts#a\n', 'unknown block'],
    ['a fact with no sentence', 'lantern-facts 1\nfact + a.b rules domain agent app\n@ src/a.ts#a\n', 'has no #say'],
    ['a partial fact with no gap', 'lantern-facts 1\nfact + a.b rules domain agent app partial\n#say x\n@ src/a.ts#a\n', 'needs #gap'],
    ['a changed fact with no was', 'lantern-facts 1\nfact ~ a.b rules domain agent app\n#say x\n@ src/a.ts#a\n', 'needs #was'],
    ['a fact with no code anchor', 'lantern-facts 1\nfact + a.b rules domain agent app\n#say x\n@test src/a.test.ts#a\n', 'no code anchor'],
    ['an unreadable line', 'lantern-facts 1\nwhat is this\n', 'cannot read'],
    ['an empty file', '', 'no facts'],
  ])('refuses %s with one message and no throw', (_name, text, expected) => {
    const res = parseFacts(text);
    expect(res.doc).toBeNull();
    expect(res.error).toContain(expected);
  });
});

describe('reading a PR ledger from the project', () => {
  it('returns the document on the dev profile', async () => {
    const root = projectWith('117', fixture('117'));
    const read = await readPrFacts(root, '117', { dev: true });
    expect(read).toMatchObject({ present: true, ok: true });
    expect(read.present && read.ok && read.doc.facts).toHaveLength(11);
  });

  it('finds nothing when the profile is not dev, whatever the file says', async () => {
    const root = projectWith('117', fixture('117'));
    expect(await readPrFacts(root, '117', { dev: false })).toEqual({ present: false });
  });

  it('finds nothing without a file for that pull request', async () => {
    const root = projectWith('117', fixture('117'));
    expect(await readPrFacts(root, '118', { dev: true })).toEqual({ present: false });
  });

  it('refuses an id that is not a pull request number', async () => {
    const root = projectWith('117', fixture('117'));
    expect(await readPrFacts(root, '../117', { dev: true })).toEqual({ present: false });
  });

  it('turns a malformed file into one error line instead of throwing', async () => {
    const root = projectWith('9', 'lantern-facts 1\nnonsense\n');
    const read = await readPrFacts(root, '9', { dev: true });
    expect(read).toMatchObject({ present: true, ok: false });
    expect(read.present && !read.ok && read.error).toContain('cannot read');
  });

  it('answers only for a registered project', async () => {
    const root = projectWith('117', fixture('117'));
    expect(await readRegisteredPrFacts(() => false, root, '117', { dev: true })).toEqual({ present: false });
    expect(await readRegisteredPrFacts(() => true, root, '117', { dev: true })).toMatchObject({ present: true, ok: true });
  });
});
