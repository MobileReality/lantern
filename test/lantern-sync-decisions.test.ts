import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseBranchRecord } from '../src/main/lantern-pr-parse';
import { git, makeTmp, write } from './helpers/git-repo';
import { REPO, removeDir, runSync } from './helpers/lantern-plan-world';

const BRANCH = 'feat/use-primitives';
const RECORD = '.lantern/local/feat__use-primitives.branch';
const REASON = 'Moves b to 2 so the caller gets the new default.';
const SECTION = '.lantern/sections/primitives.section';

let lib: { hashFile: (root: string, rel: string) => string };
let parseSkill: (text: string, file: string) => { errors: string[]; primitives: unknown[]; adrs: unknown[] };
let root: string;

function writeMap() {
  const hashOfA = lib.hashFile(root, 'src/a.ts');
  const hashOfB = lib.hashFile(root, 'src/b.ts');
  write(root, '.lantern/map/src.lantern', `lantern 1\n# src\n\nsrc/a.ts . service ${hashOfA}\n#feature core\nsrc/b.ts . util ${hashOfB}\n#feature core\n`);
}

function writeSection(ids: string[]) {
  write(root, SECTION, `lantern-section 1\n# primitives\n${ids.map((id) => `prim ${id} @ src/a.ts`).join('\n')}\n`);
  const texts = Object.fromEntries(ids.map((id) => [`prim ${id}`, `the ${id} capability`]));
  write(root, '.lantern/lang/en/sections/primitives.json', `${JSON.stringify({ text: texts })}\n`);
}

function writeAdr(slug: string) {
  write(root, `.lantern/adr/${slug}.adr`, `lantern-adr 1\n# ${slug}\n#opened 2026-12-01\n#status accepted\nfeature core\n`);
  write(root, `.lantern/lang/en/adr/${slug}.json`, `${JSON.stringify({ text: { title: slug, doing: 'doing it', why: 'because' } })}\n`);
}

function commitAll(message: string, ...paths: string[]) {
  git(root, ['add', ...paths]);
  git(root, ['commit', '-q', '-m', message]);
}

const record = () => fs.readFileSync(path.join(root, RECORD), 'utf8');
const pr = (...extra: string[]) => runSync(root, 'pr', '--base', 'main', '--branch', BRANCH, '--reason', `src/b.ts=${REASON}`, ...extra);
const verify = () => runSync(root, 'verify', '--base', 'main', '--require-pr', '--require-reason', '--branch', BRANCH);
const decisionLines = () => record().split('\n').filter((line) => /^#(primitive|adr) /.test(line));

beforeAll(async () => {
  lib = await import(pathToFileURL(path.join(REPO, 'skills', 'lantern-setup', 'scripts', 'lib.mjs')).href);
  parseSkill = (await import(pathToFileURL(path.join(REPO, 'skills', 'lantern-setup', 'scripts', 'prs.mjs')).href)).parseBranchRecord;
  root = makeTmp('lantern-sync-decisions-');
  write(root, 'src/a.ts', 'export const a = 1;\n');
  write(root, 'src/b.ts', 'export const b = 1;\n');
  write(root, '.lantern/features', 'core\n');
  write(root, '.lantern/lang/en/features.json', '{"text":{"core":"the core"}}\n');
  write(root, '.lantern/lang/en/src.lantern.json', '{"text":{"a.ts":"entry","b.ts":"helper"}}\n');
  writeMap();
  writeSection(['old-prim']);
  writeAdr('old-adr');
  git(root, ['init', '-q', '-b', 'main']);
  write(root, '.git/info/exclude', '.ai/tmp/\n');
  commitAll('base', '.');
  git(root, ['checkout', '-q', '-b', BRANCH]);
  write(root, 'src/b.ts', 'export const b = 2;\n');
  commitAll('change b', 'src/b.ts');
  writeSection(['old-prim', 'new-prim']);
  writeAdr('new-adr');
  writeMap();
  commitAll('chore: update the Lantern map', '.lantern');
});

afterAll(async () => {
  await removeDir(root);
});

describe('sync.mjs pr --primitive and --adr', () => {
  it('writes the lines after the #plan lines and both parsers read them', () => {
    const run = pr('--primitive', 'used:old-prim', '--primitive', 'added:new-prim', '--adr', 'added:new-adr', '--adr', 'superseded:old-adr');
    expect(run.status, run.stderr).toBe(0);
    expect(decisionLines()).toEqual(['#primitive used old-prim', '#primitive added new-prim', '#adr added new-adr', '#adr superseded old-adr']);
    const text = record();
    expect(text.indexOf('#primitive used old-prim')).toBeLessThan(text.indexOf('~ src/b.ts'));
    const skill = parseSkill(text, RECORD);
    expect(skill.errors).toEqual([]);
    expect(skill.primitives).toEqual([{ use: 'used', id: 'old-prim' }, { use: 'added', id: 'new-prim' }]);
    expect(skill.adrs).toEqual([{ action: 'added', slug: 'new-adr' }, { action: 'superseded', slug: 'old-adr' }]);
    expect(run.stdout).toContain('primitives used old-prim, added new-prim');
  });

  it('keeps them on a re-run without the flags and replaces each kind when its flag is given again', () => {
    const before = decisionLines();
    expect(pr().status).toBe(0);
    expect(decisionLines()).toEqual(before);
    expect(pr('--primitive', 'expanded:old-prim').status).toBe(0);
    expect(decisionLines()).toEqual(['#primitive expanded old-prim', '#adr added new-adr', '#adr superseded old-adr']);
    expect(pr('--adr', 'added:new-adr').status).toBe(0);
    expect(decisionLines()).toEqual(['#primitive expanded old-prim', '#adr added new-adr']);
  });

  it('reads an id that holds a colon whole', () => {
    expect(pr('--primitive', 'used:core:claim').status).toBe(0);
    expect(decisionLines()).toContain('#primitive used core:claim');
  });

  it('writes a repeated flag once', () => {
    expect(pr('--primitive', 'used:old-prim', '--primitive', 'used:old-prim').status).toBe(0);
    expect(decisionLines().filter((line) => line === '#primitive used old-prim')).toHaveLength(1);
  });

  it.each([
    ['a verb that is not one', ['--primitive', 'borrowed:old-prim'], /--primitive must be/],
    ['no id', ['--primitive', 'used'], /--primitive must be/],
    ['no verb', ['--primitive', 'old-prim'], /--primitive must be/],
    ['an adr action that is not one', ['--adr', 'used:old-adr'], /--adr must be/],
    ['an adr slug that is not kebab-case', ['--adr', 'added:Old_Adr'], /--adr must be/],
  ])('refuses %s with exit 2', (_label, flags, pattern) => {
    const before = record();
    const run = pr(...flags);
    expect(run.status).toBe(2);
    expect(run.stderr).toMatch(pattern);
    expect(record()).toBe(before);
  });
});

describe('sync.mjs verify on primitives and ADRs', () => {
  it('is green when every id and slug is on the branch and every added one is new', () => {
    expect(pr('--primitive', 'used:old-prim', '--primitive', 'added:new-prim', '--primitive', 'expanded:old-prim', '--adr', 'added:new-adr', '--adr', 'superseded:old-adr').status).toBe(0);
    const run = verify();
    expect(run.status, run.stdout).toBe(0);
  });

  it('fails on #primitive used nope when no such prim exists', () => {
    expect(pr('--primitive', 'used:nope', '--adr', 'added:new-adr', '--primitive', 'added:new-prim').status).toBe(0);
    const run = verify();
    expect(run.status).toBe(1);
    expect(run.stdout).toMatch(/#primitive used nope: no "prim nope" in a primitives section/);
    expect(run.stdout).not.toMatch(/new-prim|new-adr/);
  });

  it('fails on an expanded primitive that does not exist', () => {
    expect(pr('--primitive', 'expanded:nope').status).toBe(0);
    expect(verify().stdout).toMatch(/#primitive expanded nope: no "prim nope"/);
  });

  it('fails on an ADR slug that has no file', () => {
    expect(pr('--adr', 'superseded:ghost').status).toBe(0);
    const run = verify();
    expect(run.status).toBe(1);
    expect(run.stdout).toMatch(/#adr superseded ghost: no ghost\.adr in \.lantern\/adr\//);
  });

  it('fails on an added primitive that is already on the base', () => {
    expect(pr('--primitive', 'added:old-prim').status).toBe(0);
    const run = verify();
    expect(run.status).toBe(1);
    expect(run.stdout).toMatch(/#primitive added old-prim: "old-prim" is already in the primitives section on main/);
  });

  it('fails on an added ADR that is already on the base', () => {
    expect(pr('--adr', 'added:old-adr').status).toBe(0);
    const run = verify();
    expect(run.status).toBe(1);
    expect(run.stdout).toMatch(/#adr added old-adr: old-adr\.adr is already in \.lantern\/adr\/ on main/);
  });

  it('does not look at the map when the record names no primitive or ADR', () => {
    fs.rmSync(path.join(root, RECORD));
    expect(pr().status).toBe(0);
    expect(decisionLines()).toEqual([]);
    const run = verify();
    expect(run.status, run.stdout).toBe(0);
  });
});

describe('the app reads what the skill wrote', () => {
  it('parses the same primitives and ADRs from a record sync wrote', () => {
    expect(pr('--primitive', 'used:old-prim', '--primitive', 'added:new-prim', '--adr', 'added:new-adr').status).toBe(0);
    const text = record();
    const skill = parseSkill(text, RECORD);
    const app = parseBranchRecord(text, 'feat__use-primitives.branch');
    expect(app.error).toBeNull();
    expect(app.pr?.primitives).toEqual(skill.primitives);
    expect(app.pr?.adrs).toEqual(skill.adrs);
  });
});
