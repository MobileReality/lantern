import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RECORD_MODE_ENV, RecordModeError, readRecordMode, recordNeeds } from '../skills/lantern-sync/scripts/record-mode.mjs';
import { git, makeTmp, write } from './helpers/git-repo';
import { REPO, removeDir, SKILLS, SYNC_SCRIPT } from './helpers/lantern-plan-world';

const MODE_SCRIPT = path.join(SKILLS, 'lantern-sync', 'scripts', 'record-mode.mjs');
const BRANCH = 'feat/cap';
const FACTS = '.lantern/local/feat__cap.facts';
const made: string[] = [];

function homeWith(config: unknown) {
  const home = makeTmp('lantern-record-home-');
  made.push(home);
  if (config !== undefined) write(home, '.claude/lantern-extensions.json', typeof config === 'string' ? config : JSON.stringify(config));
  return home;
}

function childEnv(home: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, LANTERN_LANG: 'en', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  delete env[RECORD_MODE_ENV];
  return env;
}

describe('the record mode helper', () => {
  afterEach(() => {
    for (const dir of made.splice(0)) removeDir(dir);
  });

  it('reads flow when the file or the key is missing', () => {
    expect(readRecordMode({ home: homeWith(undefined), env: {} })).toBe('flow');
    expect(readRecordMode({ home: homeWith({ delegate: ['alpha'] }), env: {} })).toBe('flow');
  });

  it.each(['flow', 'ledger', 'both'])('reads %s as stored', (mode) => {
    expect(readRecordMode({ home: homeWith({ record: mode }), env: {} })).toBe(mode);
  });

  it.each([
    ['an unknown value', { record: 'ledgers' }, /"record" is "ledgers"; it must be one of flow, ledger, both/],
    ['a value that is not a string', { record: true }, /must be one of flow, ledger, both/],
    ['an empty value', { record: '' }, /must be one of flow, ledger, both/],
    ['a file that is not JSON', '{ record: ledger', /not valid JSON/],
    ['a file that is not an object', '["ledger"]', /not a JSON object/],
  ])('refuses %s instead of falling back', (_label, config, pattern) => {
    expect(() => readRecordMode({ home: homeWith(config), env: {} })).toThrow(RecordModeError);
    expect(() => readRecordMode({ home: homeWith(config), env: {} })).toThrow(pattern);
  });

  it('lets the environment override the file for one run, and refuses a bad override', () => {
    const home = homeWith({ record: 'ledger' });
    expect(readRecordMode({ home, env: { [RECORD_MODE_ENV]: 'both' } })).toBe('both');
    expect(readRecordMode({ home, env: { [RECORD_MODE_ENV]: '' } })).toBe('ledger');
    expect(() => readRecordMode({ home, env: { [RECORD_MODE_ENV]: 'nope' } })).toThrow(/LANTERN_RECORD_MODE/);
  });

  it('says what each mode demands', () => {
    expect(recordNeeds('flow')).toEqual({ guide: true, facts: false });
    expect(recordNeeds('ledger')).toEqual({ guide: false, facts: true });
    expect(recordNeeds('both')).toEqual({ guide: true, facts: true });
    expect(() => recordNeeds('nope')).toThrow(RecordModeError);
  });

  it('prints the mode on the command line and exits 2 on a bad one', () => {
    const good = spawnSync(process.execPath, [MODE_SCRIPT], { env: childEnv(homeWith({ record: 'ledger' })), encoding: 'utf8' });
    expect(good.status).toBe(0);
    expect(good.stdout).toBe('record-mode: ledger\n');
    const bad = spawnSync(process.execPath, [MODE_SCRIPT], { env: childEnv(homeWith({ record: 'x' })), encoding: 'utf8' });
    expect(bad.status).toBe(2);
    expect(bad.stderr).toMatch(/must be one of/);
  });
});

describe('sync.mjs verify under each record mode', () => {
  let root: string;
  let lib: { hashFile: (root: string, rel: string) => string };

  const sync = (mode: string | null, ...args: string[]) => {
    const home = homeWith(mode === null ? undefined : { record: mode });
    const result = spawnSync(process.execPath, [SYNC_SCRIPT, ...args, '--root', root], { cwd: root, env: childEnv(home), encoding: 'utf8' });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  };
  const gate = (mode: string | null) => sync(mode, 'verify', '--base', 'main', '--branch', BRANCH, '--require-pr', '--require-reason', '--require-order', '--require-flow', '--require-guide');
  const tmpFile = (name: string, value: unknown) => {
    write(root, `.ai/tmp/${name}`, JSON.stringify(value));
    return `.ai/tmp/${name}`;
  };
  const story = { title: 'A caller reads a capped value', steps: [{ kind: 'actor', text: 'Caller', files: ['src/a.ts'] }, { kind: 'action', text: 'reads' }] };
  const record = (...extra: string[]) =>
    sync(null, 'pr', '--base', 'main', '--branch', BRANCH, '--reason-file', tmpFile('reason.json', { 'src/a.ts': 'Caps a so callers can size a buffer.' }), '--order-file', tmpFile('order.json', ['src/a.ts']), ...extra);
  const facts = {
    purpose: 'a is capped at five.',
    facts: [{ id: 'a.cap', change: '~', block: 'rules', reason: 'domain', decided: 'ticket', scope: 'app', say: 'a is at most five.', was: 'a was one.', why: 'Callers size a buffer by it.', anchors: [{ path: 'src/a.ts', symbol: 'LIMIT' }] }],
  };

  beforeEach(async () => {
    lib = await import(pathToFileURL(path.join(REPO, 'skills', 'lantern-setup', 'scripts', 'lib.mjs')).href);
    root = makeTmp('lantern-record-mode-');
    write(root, 'src/a.ts', 'export const a = 1;\n');
    git(root, ['init', '-q', '-b', 'main']);
    write(root, '.git/info/exclude', '.ai/tmp/\n');
    write(root, '.lantern/map/src.lantern', `lantern 1\n# src\n\nsrc/a.ts . util ${lib.hashFile(root, 'src/a.ts')}\n`);
    write(root, '.lantern/lang/en/src.lantern.json', '{"text":{"a.ts":"the value"}}\n');
    git(root, ['add', '.']);
    git(root, ['commit', '-q', '-m', 'base']);
    git(root, ['checkout', '-q', '-b', BRANCH]);
    write(root, 'src/a.ts', 'export const LIMIT = 5;\nexport const a = LIMIT;\n');
    git(root, ['commit', '-q', '-am', 'feat: cap a']);
    write(root, '.lantern/map/src.lantern', `lantern 1\n# src\n\nsrc/a.ts . util ${lib.hashFile(root, 'src/a.ts')}\n`);
    git(root, ['commit', '-q', '-am', 'chore: update the Lantern map']);
  });

  afterEach(() => {
    removeDir(root);
    for (const dir of made.splice(0)) removeDir(dir);
  });

  it('flow, unset or stored, gates exactly as before and never asks for facts', () => {
    expect(record('--flow-file', tmpFile('flow.json', [story])).status).toBe(0);
    const unset = gate(null);
    const stored = gate('flow');
    expect(unset.status).toBe(1);
    expect(unset.stdout).toMatch(/no guide/);
    expect(unset.stdout).not.toMatch(/facts|record-mode/);
    expect(stored.stdout).toBe(unset.stdout);
    expect(sync('flow', 'verify', '--base', 'main', '--branch', BRANCH, '--require-pr', '--require-reason', '--require-order', '--require-flow').status).toBe(0);
  });

  it('--record-mode judges by the given mode whatever the setting says', () => {
    expect(record('--flow-file', tmpFile('flow.json', [story])).status).toBe(0);
    const asGiven = (setting: string, given: string) => sync(setting, 'verify', '--base', 'main', '--branch', BRANCH, '--require-pr', '--require-reason', '--require-order', '--require-flow', '--require-guide', '--record-mode', given);
    const flowRun = asGiven('ledger', 'flow');
    expect(flowRun.status).toBe(1);
    expect(flowRun.stdout).toMatch(/no guide/);
    expect(flowRun.stdout).not.toMatch(/facts/);
    const ledgerRun = asGiven('flow', 'ledger');
    expect(ledgerRun.status).toBe(1);
    expect(ledgerRun.stdout).toContain(`${FACTS}: missing`);
    expect(ledgerRun.stdout).not.toMatch(/no guide/);
    expect(asGiven('flow', 'nope').status).toBe(2);
  });

  it('ledger demands the facts and the flow but not the guide', () => {
    expect(record().status).toBe(0);
    const noFlow = gate('ledger');
    expect(noFlow.status).toBe(1);
    expect(noFlow.stdout).toMatch(/no flow/);
    expect(record('--flow-file', tmpFile('flow.json', [story])).status).toBe(0);
    const missing = gate('ledger');
    expect(missing.status).toBe(1);
    expect(missing.stdout).toContain(`${FACTS}: missing`);
    expect(missing.stdout).not.toMatch(/no guide/);
    const written = sync('ledger', 'facts', '--base', 'main', '--branch', BRANCH, '--facts-file', tmpFile('facts.json', facts));
    expect(written.status, written.stderr).toBe(0);
    expect(fs.readFileSync(path.join(root, FACTS), 'utf8')).toMatch(/^lantern-facts 1\n#branch feat\/cap\n/);
    const green = gate('ledger');
    expect(green.status, green.stdout).toBe(0);
    expect(green.stdout).toMatch(/^record-mode: ledger/m);
  });

  it('both demands the guide and the facts', () => {
    expect(record('--flow-file', tmpFile('flow.json', [story])).status).toBe(0);
    expect(sync('both', 'facts', '--base', 'main', '--branch', BRANCH, '--facts-file', tmpFile('facts.json', facts)).status).toBe(0);
    const noGuide = gate('both');
    expect(noGuide.status).toBe(1);
    expect(noGuide.stdout).toMatch(/no guide/);
    const guide = { summary: 'a is capped.', risk: { level: 'low', why: 'One constant.' }, steps: [{ title: 'The cap', why: 'The rule.', careful: false, hunks: ['src/a.ts'] }] };
    expect(record('--guide-file', tmpFile('guide.json', guide)).status).toBe(0);
    expect(gate('both').status).toBe(0);
    fs.rmSync(path.join(root, FACTS));
    const noFacts = gate('both');
    expect(noFacts.status).toBe(1);
    expect(noFacts.stdout).toContain(`${FACTS}: missing`);
  });

  it('stops verify with exit 2 on a bad stored mode', () => {
    expect(record('--flow-file', tmpFile('flow.json', [story])).status).toBe(0);
    const loud = gate('ledgers');
    expect(loud.status).toBe(2);
    expect(loud.stderr).toMatch(/record mode: .*must be one of flow, ledger, both/);
  });
});
