import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { RECORD_MODE_ENV, RECORD_MODES } from '../skills/lantern-sync/scripts/record-mode.mjs';
import { recordRulesFile } from '../skills/lantern-sync/scripts/record-rules.mjs';
import { installBundleGuarded } from '../scripts/lantern-bundle.mjs';
import { git, makeTmp, write } from './helpers/git-repo';
import { REPO, removeDir, SKILLS, SYNC_SCRIPT } from './helpers/lantern-plan-world';
import { makeRepo } from './support/bundle-fixtures';

const RULES = path.join(SKILLS, 'lantern-sync', 'record');
const read = (file: string) => fs.readFileSync(file, 'utf8');
const section = (text: string, heading: string) => {
  const start = text.indexOf(`${heading}\n`);
  expect(start, `${heading} is in the file`).toBeGreaterThanOrEqual(0);
  const rest = text.slice(start + heading.length);
  const end = rest.search(/\n#{2,3} /);
  return end < 0 ? rest : rest.slice(0, end);
};

describe('sync.mjs status names the record rules of the mode', () => {
  const homes: string[] = [];
  let root: string;

  beforeAll(async () => {
    const lib = await import(pathToFileURL(path.join(REPO, 'skills', 'lantern-setup', 'scripts', 'lib.mjs')).href);
    root = makeTmp('lantern-record-rules-');
    write(root, 'src/a.ts', 'export const a = 1;\n');
    git(root, ['init', '-q', '-b', 'main']);
    write(root, '.lantern/map/src.lantern', `lantern 1\n# src\n\nsrc/a.ts . util ${lib.hashFile(root, 'src/a.ts')}\n`);
    write(root, '.lantern/lang/en/src.lantern.json', '{"text":{"a.ts":"the value"}}\n');
    git(root, ['add', '.']);
    git(root, ['commit', '-q', '-m', 'base']);
  });

  afterEach(() => {
    for (const dir of homes.splice(0)) removeDir(dir);
  });

  afterAll(() => removeDir(root));

  const status = (config: unknown, env: Record<string, string> = {}) => {
    const home = makeTmp('lantern-record-rules-home-');
    homes.push(home);
    if (config !== undefined) write(home, '.claude/lantern-extensions.json', JSON.stringify(config));
    const childEnv: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home, LANTERN_LANG: 'en', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
    delete childEnv[RECORD_MODE_ENV];
    const result = spawnSync(process.execPath, [SYNC_SCRIPT, 'status', '--root', root], { cwd: root, env: { ...childEnv, ...env }, encoding: 'utf8' });
    return { code: result.status, out: result.stdout, err: result.stderr, rules: /^record-rules: (.+)$/m.exec(result.stdout)?.[1] };
  };

  it('prints the flow rules when nothing is set', () => {
    const result = status(undefined);
    expect(result.code).toBe(0);
    expect(result.rules).toBe(path.join(RULES, 'flow.md'));
    expect(result.out).toMatch(/^record-mode: flow$/m);
  });

  it.each(RECORD_MODES)('prints the %s rules when the file stores it', (mode) => {
    const result = status({ record: mode });
    expect(result.rules).toBe(path.join(RULES, `${mode}.md`));
    expect(result.out).toMatch(new RegExp(`^record-mode: ${mode}$`, 'm'));
    expect(fs.existsSync(result.rules ?? '')).toBe(true);
  });

  it.each(RECORD_MODES)('prints the %s rules when the environment says so over the file', (mode) => {
    const other = RECORD_MODES.find((m: string) => m !== mode);
    expect(status({ record: other }, { [RECORD_MODE_ENV]: mode }).rules).toBe(path.join(RULES, `${mode}.md`));
  });

  it('exits 2 and prints no rules path on an invalid mode', () => {
    for (const result of [status({ record: 'ledgers' }), status(undefined, { [RECORD_MODE_ENV]: 'nope' })]) {
      expect(result.code).toBe(2);
      expect(result.rules).toBeUndefined();
      expect(result.err).toMatch(/record mode: .*must be one of flow, ledger, both/);
    }
  });

  it('refuses a mode name with no rules file instead of passing a missing path on', () => {
    expect(() => recordRulesFile('nope')).toThrow(/must be one of/);
  });
});

describe('the record rules files', () => {
  const rules = Object.fromEntries(RECORD_MODES.map((mode: string) => [mode, read(path.join(RULES, `${mode}.md`))]));

  it('are exactly one per mode', () => {
    expect(fs.readdirSync(RULES).sort()).toEqual(RECORD_MODES.map((mode: string) => `${mode}.md`).sort());
  });

  it.each(RECORD_MODES)('open on the title of %s alone', (mode) => {
    expect(rules[mode].startsWith(`# Record rules: ${mode}\n`)).toBe(true);
  });

  it('keep the guide out of ledger and the facts out of flow', () => {
    expect(rules.flow).not.toMatch(/facts|ledger/i);
    expect(rules.ledger).not.toMatch(/guide\.json/);
    expect(rules.ledger).toContain('--reason-file');
    expect(rules.flow).toContain('--guide-file');
  });

  it('name no other mode', () => {
    for (const mode of RECORD_MODES) {
      for (const other of RECORD_MODES.filter((m: string) => m !== mode)) {
        expect(rules[mode], `${mode}.md mentions ${other}.md`).not.toMatch(new RegExp(`record/${other}\\.md`));
      }
    }
  });

  it('carry in both what flow and ledger carry, word for word', () => {
    const guide = section(rules.flow, '### The guide');
    const facts = section(rules.ledger, '### The facts');
    expect(rules.both).toContain(guide.trim());
    expect(rules.both).toContain(facts.trim());
    expect(rules.both).toContain(section(rules.flow, '## At handover (the orchestrator)').trim());
  });
});

describe('the protocol and the two SKILL.md files carry no rule of one mode', () => {
  const files = {
    'lantern-delegate/protocol.md': read(path.join(SKILLS, 'lantern-delegate', 'protocol.md')),
    'lantern-delegate/SKILL.md': read(path.join(SKILLS, 'lantern-delegate', 'SKILL.md')),
    'lantern-sync/SKILL.md': read(path.join(SKILLS, 'lantern-sync', 'SKILL.md')),
    'lantern-delegate-complex/SKILL.md': read(path.join(SKILLS, 'lantern-delegate-complex', 'SKILL.md')),
  };
  const BRANCHES = [
    /under (record mode )?`(flow|ledger|both)`/,
    /\*\*`(flow|ledger|both)`/,
    /`ledger` (or|and) `both`/,
    /`flow`, `ledger` or `both`/,
    /write no guide/i,
    /Write the guide/,
    /Every re-run of step 10 is followed/,
    /--guide-file \.ai\/tmp\/guide\.json/,
    /the PR record with its guide/,
    /Read the guide's/,
  ];
  const FILES_OF_A_MODE = [/\.ai\/tmp\/(guide|facts)\.json/, /--guide-file/, /--facts-file/, /sync\.mjs facts\b/, /<id>\.facts/, /Behaviour Ledger facts/];

  it.each(Object.keys(files))('%s has no branch that tells one mode from another', (name) => {
    const found = BRANCHES.filter((pattern) => pattern.test(files[name as keyof typeof files])).map(String);
    expect(found).toEqual([]);
  });

  it.each(['lantern-delegate/protocol.md', 'lantern-delegate/SKILL.md'])('%s names no file or command that only one mode writes', (name) => {
    const found = FILES_OF_A_MODE.filter((pattern) => pattern.test(files[name as keyof typeof files])).map(String);
    expect(found).toEqual([]);
  });

  it('keeps the protocol free of the words facts and ledger, and of the guide as a thing to write', () => {
    const protocol = files['lantern-delegate/protocol.md'];
    expect(protocol).not.toMatch(/\b(facts|ledger)\b/i);
    expect(protocol.replace(/--require-guide/g, '')).not.toMatch(/\bguide\b/i);
  });

  it('has the delegate read the file status prints, and no mode file by name', () => {
    const protocol = files['lantern-delegate/protocol.md'];
    expect(protocol).toContain('`record-rules: <absolute path>`');
    expect(protocol).toMatch(/Read that file in full now/);
    expect(protocol).not.toMatch(/record\/(flow|ledger|both)\.md/);
  });

  it('sends the orchestrator to the same file for what to read in the record', () => {
    const skill = files['lantern-delegate/SKILL.md'];
    expect(skill).toContain('`record-rules: <absolute path>`');
    expect(skill).toContain('"At handover" section');
  });
});

describe('the record rules reach a project with the bundle', () => {
  let tmp: string;

  afterEach(() => removeDir(tmp));

  it('installs the folder with every mode file, byte for byte', async () => {
    tmp = makeTmp('lantern-record-rules-install-');
    const home = path.join(tmp, 'home');
    fs.mkdirSync(home);
    const project = makeRepo(path.join(tmp, 'project'));
    await installBundleGuarded({ project, root: SKILLS, home, provider: 'claude' });
    const installed = path.join(project, '.claude', 'skills', 'lantern-sync', 'record');
    expect(fs.readdirSync(installed).sort()).toEqual(RECORD_MODES.map((mode: string) => `${mode}.md`).sort());
    for (const mode of RECORD_MODES) expect(read(path.join(installed, `${mode}.md`))).toBe(read(path.join(RULES, `${mode}.md`)));
    expect(fs.existsSync(path.join(project, '.claude', 'skills', 'lantern-sync', 'scripts', 'record-rules.mjs'))).toBe(true);
  });
});
