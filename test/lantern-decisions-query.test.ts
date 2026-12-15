import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeVocabProject, removeVocabProjects, runScript } from './helpers/lantern-vocab-project';

afterEach(removeVocabProjects);

const adrBody = (slug: string, status: string, links: string[]) =>
  `lantern-adr 1\n# ${slug}\n#opened 2026-12-15\n#status ${status}\n${links.join('\n')}\n`;

function adrTexts(slug: string) {
  return { title: `Title of ${slug}`, doing: `doing ${slug}`, why: `why ${slug}`, 'not-doing': `not doing ${slug}`, revisit: `revisit ${slug}` };
}

let root: string;

function write(rel: string, content: string) {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), content);
}

function addAdr(slug: string, status: string, links: string[]) {
  write(`.lantern/adr/${slug}.adr`, adrBody(slug, status, links));
  write(`.lantern/lang/en/adr/${slug}.json`, `${JSON.stringify({ text: adrTexts(slug) })}\n`);
}

function decisions(...args: string[]) {
  return runScript('decisions.mjs', [...args, '--root', root]);
}

beforeEach(() => {
  root = makeVocabProject({
    files: [
      { path: 'src/a.ts', feature: 'alpha' },
      { path: 'src/b.ts', feature: 'alpha' },
      { path: 'src/c.ts', feature: 'beta' },
    ],
    features: ['alpha', 'beta'],
  });
  write(
    '.lantern/sections/primitives.section',
    [
      'lantern-section 1',
      '# primitives',
      'prim shout @ src/a.ts#name',
      'prim whisper @ src/b.ts',
      'prim mumble @ src/c.ts',
      'notprim murmur @ src/a.ts',
      '',
    ].join('\n'),
  );
  write(
    '.lantern/lang/en/sections/primitives.json',
    `${JSON.stringify({
      text: {
        'prim shout': 'when a job needs loud output',
        'prim shout replaces': 'hand-rolled uppercase helpers',
        'prim whisper': 'when output must be quiet',
        'prim mumble': 'when nobody should hear',
        'notprim murmur': 'a single call site',
      },
    })}\n`,
  );
  addAdr('direct-adr', 'accepted', ['file src/a.ts#name']);
  addAdr('linked-adr', 'proposed', ['feature alpha']);
  addAdr('beta-adr', 'accepted', ['feature beta']);
  addAdr('old-adr', 'deprecated', ['file src/a.ts']);
  addAdr('replaced-adr', 'superseded direct-adr', ['file src/a.ts', 'feature alpha']);
});

describe('decisions.mjs', () => {
  it('prints what cites a file, with its place, text and reason', () => {
    const result = decisions('--file', 'src/a.ts');
    expect(result.status).toBe(0);
    expect(result.out).toContain('primitive shout — .lantern/sections/primitives.section');
    expect(result.out).toContain('use: when a job needs loud output');
    expect(result.out).toContain('replaces: hand-rolled uppercase helpers');
    expect(result.out).toContain('matched: cites src/a.ts#name');
    expect(result.out).toContain('adr direct-adr (accepted) — .lantern/adr/direct-adr.adr');
    expect(result.out).toContain('doing: doing direct-adr');
    expect(result.out).toContain('why: why direct-adr');
    expect(result.out).toContain('not doing: not doing direct-adr');
    expect(result.out).toContain('revisit when: revisit direct-adr');
  });

  it('brings in the feature of the file, by a link or by a cited file of it', () => {
    const result = decisions('--file', 'src/a.ts');
    expect(result.out).toContain('adr linked-adr (proposed)');
    expect(result.out).toContain('linked to feature alpha');
    expect(result.out).toContain('primitive whisper');
    expect(result.out).toContain('cites src/b.ts, a file of feature alpha');
    expect(result.out).not.toContain('mumble');
    expect(result.out).not.toContain('beta-adr');
  });

  it('answers a feature id alone', () => {
    const result = decisions('--feature', 'beta');
    expect(result.status).toBe(0);
    expect(result.out).toContain('adr beta-adr');
    expect(result.out).toContain('primitive mumble');
    expect(result.out).not.toContain('shout');
    expect(result.out).not.toContain('linked-adr');
  });

  it('warns about a named non-primitive', () => {
    const result = decisions('--file', 'src/a.ts');
    expect(result.out).toContain('WARNING murmur — named, but not a primitive');
    expect(result.out).toContain('why not: a single call site');
  });

  it('never prints a deprecated or a superseded ADR', () => {
    const files = decisions('--file', 'src/a.ts');
    const feature = decisions('--feature', 'alpha', '--json');
    for (const out of [files.out, feature.out]) {
      expect(out).not.toContain('old-adr');
      expect(out).not.toContain('replaced-adr');
    }
  });

  it('caps the entries and says how many were left out', () => {
    const result = decisions('--file', 'src/a.ts', '--limit', '2');
    const printed = result.out.match(/^(primitive|adr|WARNING) /gm) ?? [];
    expect(printed).toHaveLength(2);
    expect(result.out).toContain('3 more left out (limit 2, 5 match)');
    expect(result.out).toContain('primitive shout');
    expect(result.out).toContain('WARNING murmur');
    expect(result.out).not.toContain('direct-adr');
  });

  it('says so when nothing covers the file', () => {
    const empty = makeVocabProject({ files: [{ path: 'src/a.ts' }] });
    const result = runScript('decisions.mjs', ['--file', 'src/a.ts', '--root', empty]);
    expect(result.status).toBe(0);
    expect(result.out).toContain('no primitives or ADRs cover src/a.ts');
  });

  it('prints the same as JSON', () => {
    const parsed = JSON.parse(decisions('--file', 'src/c.ts', '--json').stdout);
    expect(parsed.omitted).toBe(0);
    expect(parsed.entries.map((e: { id: string }) => e.id).sort()).toEqual(['beta-adr', 'mumble']);
  });

  it('refuses no target, an unknown feature and a bad limit', () => {
    expect(decisions().status).toBe(2);
    expect(decisions('--feature', 'nowhere').out).toContain('unknown feature nowhere');
    expect(decisions('--file', 'src/a.ts', '--limit', '0').status).toBe(2);
  });
});
