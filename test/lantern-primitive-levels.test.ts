import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { load } from '../src/main/lantern';
import { GROUPS_FROM } from '../skills/lantern-setup/scripts/sections.mjs';
import { PRIMITIVE_GROUP_KIND, PRIMITIVE_GROUP_PREFIX, PRIMITIVE_IMPORTANCE, PRIMITIVE_IMPORTANCE_WORDS } from '../src/shared/lantern-kinds';
import { makeVocabProject, removeVocabProjects, runScript } from './helpers/lantern-vocab-project';

afterEach(removeVocabProjects);

const FILES = [{ path: 'src/a.ts' }, { path: 'src/b.ts' }, { path: 'src/c.ts' }];

function project(section: string, texts: Record<string, string>) {
  const root = makeVocabProject({ files: FILES });
  const write = (rel: string, content: string) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), content);
  };
  write('.lantern/sections/primitives.section', `lantern-section 1\n# primitives\n${section}\n`);
  write('.lantern/lang/en/sections/primitives.json', `${JSON.stringify({ text: texts })}\n`);
  return root;
}

const GROUPED = [
  'group tests',
  'group app',
  'prim alpha core in:tests @ src/a.ts',
  'prim bravo in:app @ src/b.ts',
  'prim charlie niche in:app @ src/c.ts',
  'notprim delta in:tests @ src/a.ts',
].join('\n');

const GROUPED_TEXTS = {
  'group tests': 'Tests',
  'group app': 'App UI',
  'prim alpha': 'when a job needs alpha',
  'prim bravo': 'when a job needs bravo',
  'prim charlie': 'only for the charlie situation',
  'notprim delta': 'no callers',
};

const OLD_FORM = ['prim alpha @ src/a.ts', 'prim bravo @ src/b.ts', 'notprim delta @ src/a.ts'].join('\n');
const OLD_TEXTS = { 'prim alpha': 'when a job needs alpha', 'prim bravo': 'when a job needs bravo', 'notprim delta': 'no callers' };

describe('validate.mjs primitive groups and importance', () => {
  it('accepts groups, core and niche, and counts the groups', () => {
    const result = runScript('validate.mjs', [project(GROUPED, GROUPED_TEXTS)]);
    expect(result.out).toContain('section primitives (primitives): group 2, prim 3, notprim 1');
    expect(result.out).not.toContain('FAIL');
    expect(result.status).toBe(0);
  });

  it('still accepts the old form with no groups and no importance', () => {
    const result = runScript('validate.mjs', [project(OLD_FORM, OLD_TEXTS)]);
    expect(result.out).toContain('section primitives (primitives): prim 2, notprim 1');
    expect(result.out).not.toContain('has no group');
    expect(result.status).toBe(0);
  });

  it('needs no groups below 6 entries, and warns from 6 on, naming the count and the form to add', () => {
    const entries = (ids: string[]) => ids.map((id) => `prim ${id} @ src/a.ts`).join('\n');
    const texts = (ids: string[]) => Object.fromEntries(ids.map((id) => [`prim ${id}`, 'when a job needs it']));
    const two = ['alpha', 'bravo'];
    const five = ['alpha', 'bravo', 'charlie', 'delta', 'echo'];
    const six = [...five, 'foxtrot'];
    for (const ids of [two, five]) {
      const small = runScript('validate.mjs', [project(entries(ids), texts(ids))]);
      expect(small.status).toBe(0);
      expect(small.out).not.toContain('no group declared');
    }
    const large = runScript('validate.mjs', [project(entries(six), texts(six))]);
    expect(large.status).toBe(0);
    expect(large.out).toContain('6 entries and no group declared');
    expect(large.out).toContain('add "group <id>" lines');
    expect(large.out).toContain('in:<group> on every prim');
    const grouped = runScript('validate.mjs', [project(`group jobs\n${six.map((id) => `prim ${id} in:jobs @ src/a.ts`).join('\n')}`, { ...texts(six), 'group jobs': 'Jobs' })]);
    expect(grouped.out).not.toContain('no group declared');
  });

  it('exports the one threshold the validator and the harness check share', () => {
    expect(GROUPS_FROM).toBe(6);
  });

  it('fails a group that is not declared, naming the line and the accepted form', () => {
    const result = runScript('validate.mjs', [project('group tests\nprim alpha in:ghost @ src/a.ts', { 'group tests': 'Tests', 'prim alpha': 'when' })]);
    expect(result.status).toBe(1);
    expect(result.out).toContain('primitives.section:4: group "ghost" is not declared');
    expect(result.out).toContain('in:<group> must name a declared group (tests)');
  });

  it('fails a group that needs a label and has none', () => {
    const result = runScript('validate.mjs', [project('group tests\nprim alpha in:tests @ src/a.ts', { 'prim alpha': 'when' })]);
    expect(result.status).toBe(1);
    expect(result.out).toContain('no en text for "group tests"');
  });

  it('fails a group with a citation', () => {
    const result = runScript('validate.mjs', [project('group tests @ src/a.ts\nprim alpha in:tests @ src/a.ts', { 'group tests': 'Tests', 'prim alpha': 'when' })]);
    expect(result.status).toBe(1);
    expect(result.out).toContain('primitives.section:3: "group" takes no citation; accepted form: group <id>');
  });

  it.each([
    ['an importance word after the group', 'prim alpha in:tests core @ src/a.ts', /unexpected "core"; accepted form: prim <id> \[core\|niche\] \[in:<group>\] @ <path\[#symbol\]>\.\.\./],
    ['an unknown importance word', 'prim alpha vital @ src/a.ts', /unexpected "vital"; accepted form: prim <id> \[core\|niche\]/],
    ['the word normal, which is the default and never written', 'prim alpha normal @ src/a.ts', /unexpected "normal"/],
    ['an importance on a notprim', 'notprim alpha core @ src/a.ts', /"notprim" has no importance, only a group; accepted form: notprim <id> \[in:<group>\] @/],
    ['two importance words', 'prim alpha core niche @ src/a.ts', /unexpected "niche"/],
    ['an empty group name', 'prim alpha in: @ src/a.ts', /must name a group as in:<group>/],
  ])('fails %s', (_label, line, pattern) => {
    const result = runScript('validate.mjs', [project(`group tests\n${line}`, { 'group tests': 'Tests', 'prim alpha': 'when', 'notprim alpha': 'why' })]);
    expect(result.status).toBe(1);
    expect(result.out).toMatch(pattern);
    expect(result.out).toContain('primitives.section:4:');
  });

  it('warns about a primitive with no group once the section declares groups, and about a group nothing uses', () => {
    const result = runScript('validate.mjs', [project('group tests\ngroup spare\nprim alpha in:tests @ src/a.ts\nprim bravo @ src/b.ts', { 'group tests': 'Tests', 'group spare': 'Spare', 'prim alpha': 'when', 'prim bravo': 'when' })]);
    expect(result.status).toBe(0);
    expect(result.out).toContain('primitive "bravo" has no group');
    expect(result.out).toContain('group "spare" is used by no entry');
    expect(result.out).not.toContain('primitive "alpha" has no group');
  });
});

describe('decisions.mjs importance and group', () => {
  const run = (root: string, ...args: string[]) => runScript('decisions.mjs', [...args, '--root', root]);

  it('prints the importance and the group label of a primitive, and the group of a notprim', () => {
    const root = project(GROUPED, GROUPED_TEXTS);
    const out = run(root, '--file', 'src/a.ts').out;
    expect(out).toContain('importance: core; group: Tests');
    expect(out).toContain('WARNING delta');
    expect(out).toContain('group: Tests');
    expect(run(root, '--file', 'src/c.ts').out).toContain('importance: niche; group: App UI');
  });

  it('prints normal for a primitive with no word and no group', () => {
    const out = run(project(OLD_FORM, OLD_TEXTS), '--file', 'src/b.ts').out;
    expect(out).toContain('importance: normal');
    expect(out).not.toContain('group:');
  });

  it('carries the importance and group in --json, the notprim with a group and no importance', () => {
    const root = project(GROUPED, GROUPED_TEXTS);
    const entries = JSON.parse(run(root, '--file', 'src/a.ts', '--json').stdout).entries;
    const byId = Object.fromEntries(entries.map((e: { id: string }) => [e.id, e]));
    expect(byId.alpha).toMatchObject({ importance: 'core', group: 'tests', groupLabel: 'Tests' });
    expect(byId.delta).toMatchObject({ group: 'tests', groupLabel: 'Tests' });
    expect(byId.delta).not.toHaveProperty('importance');
    const old = JSON.parse(run(project(OLD_FORM, OLD_TEXTS), '--file', 'src/b.ts', '--json').stdout).entries[0];
    expect(old).toMatchObject({ importance: 'normal', group: null, groupLabel: null });
  });

  it('puts core before normal before niche among equally strong matches, so a limit never drops a core one for a niche one', () => {
    const lines = ['prim zulu niche @ src/a.ts', 'prim mike @ src/a.ts', 'prim alpha niche @ src/a.ts', 'prim yankee core @ src/a.ts'].join('\n');
    const texts = { 'prim zulu': 'z', 'prim mike': 'm', 'prim alpha': 'a', 'prim yankee': 'y' };
    const root = project(lines, texts);
    const all = JSON.parse(run(root, '--file', 'src/a.ts', '--json').stdout).entries.map((e: { id: string }) => e.id);
    expect(all).toEqual(['yankee', 'mike', 'alpha', 'zulu']);
    const cut = JSON.parse(run(root, '--file', 'src/a.ts', '--limit', '2', '--json').stdout);
    expect(cut.entries.map((e: { id: string }) => e.id)).toEqual(['yankee', 'mike']);
    expect(cut.omitted).toBe(2);
  });

  it('keeps a stronger match first whatever its importance', () => {
    const root = makeVocabProject({ files: [{ path: 'src/a.ts', feature: 'f' }, { path: 'src/b.ts', feature: 'f' }], features: ['f'] });
    const write = (rel: string, content: string) => fs.writeFileSync(path.join(root, rel), content);
    fs.mkdirSync(path.join(root, '.lantern/sections'), { recursive: true });
    fs.mkdirSync(path.join(root, '.lantern/lang/en/sections'), { recursive: true });
    write('.lantern/sections/primitives.section', 'lantern-section 1\n# primitives\nprim near core @ src/b.ts\nprim direct niche @ src/a.ts\n');
    write('.lantern/lang/en/sections/primitives.json', `${JSON.stringify({ text: { 'prim near': 'n', 'prim direct': 'd' } })}\n`);
    const ids = JSON.parse(run(root, '--file', 'src/a.ts', '--json').stdout).entries.map((e: { id: string }) => e.id);
    expect(ids).toEqual(['direct', 'near']);
  });
});

describe('the app loader reads importance and groups', () => {
  it('loads the groups in declaration order with their labels, and each entry with its importance and group', async () => {
    const data = await load(project(GROUPED, GROUPED_TEXTS));
    const section = data.sections[0];
    if (section.type !== 'primitives') throw new Error('not a primitives section');
    expect(section.groups).toEqual([
      { id: 'tests', label: 'Tests' },
      { id: 'app', label: 'App UI' },
    ]);
    expect(section.primitives.map((p) => [p.id, p.importance, p.group])).toEqual([
      ['alpha', 'core', 'tests'],
      ['bravo', 'normal', 'app'],
      ['charlie', 'niche', 'app'],
    ]);
    expect(section.notPrimitives.map((p) => [p.id, p.group])).toEqual([['delta', 'tests']]);
    expect(data.warnings.filter((w) => w.includes('primitives.section'))).toEqual([]);
  });

  it('loads the old form as normal importance with no group and no groups', async () => {
    const data = await load(project(OLD_FORM, OLD_TEXTS));
    const section = data.sections[0];
    if (section.type !== 'primitives') throw new Error('not a primitives section');
    expect(section.groups).toEqual([]);
    expect(section.primitives.map((p) => [p.id, p.importance, p.group])).toEqual([
      ['alpha', 'normal', null],
      ['bravo', 'normal', null],
    ]);
    expect(section.notPrimitives.map((p) => p.group)).toEqual([null]);
  });

  it('keeps the section when a group is undeclared or a word is unknown, with a warning each', async () => {
    const lines = ['group tests', 'prim alpha vital in:ghost @ src/a.ts', 'prim bravo core in:tests @ src/b.ts', 'notprim delta core @ src/a.ts'].join('\n');
    const data = await load(project(lines, { 'group tests': 'Tests', 'prim alpha': 'a', 'prim bravo': 'b', 'notprim delta': 'd' }));
    const section = data.sections[0];
    if (section.type !== 'primitives') throw new Error('not a primitives section');
    expect(section.primitives.map((p) => [p.id, p.importance, p.group])).toEqual([
      ['alpha', 'normal', null],
      ['bravo', 'core', 'tests'],
    ]);
    expect(section.notPrimitives.map((p) => [p.id, p.group])).toEqual([['delta', null]]);
    const warnings = data.warnings.join('\n');
    expect(warnings).toContain('unknown word "vital"; ignored');
    expect(warnings).toContain('group "ghost" is not declared; shown without a group');
    expect(warnings).toContain('unknown word "core"; ignored');
  });

  it('falls back to the group id when its label is missing', async () => {
    const data = await load(project('group tests\nprim alpha in:tests @ src/a.ts', { 'prim alpha': 'a' }));
    const section = data.sections[0];
    if (section.type !== 'primitives') throw new Error('not a primitives section');
    expect(section.groups).toEqual([{ id: 'tests', label: 'tests' }]);
  });
});

describe('the words of the grammar are the same in the skill and the app', () => {
  it('pins the skill constants against the shared ones', async () => {
    const skill = await import(pathToFileURL(path.join(__dirname, '..', 'skills', 'lantern-setup', 'scripts', 'sections.mjs')).href);
    expect(skill.IMPORTANCE_WORDS).toEqual([...PRIMITIVE_IMPORTANCE_WORDS]);
    expect(Object.values(skill.IMPORTANCE)).toEqual(Object.values(PRIMITIVE_IMPORTANCE));
    expect(skill.GROUP_KIND).toBe(PRIMITIVE_GROUP_KIND);
    expect(skill.GROUP_PREFIX).toBe(PRIMITIVE_GROUP_PREFIX);
  });
});
