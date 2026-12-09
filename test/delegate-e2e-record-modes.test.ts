import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as checks from '../scripts/e2e-delegate/checks.mjs';
import { main } from '../scripts/e2e-delegate/run.mjs';
import { parseArgs, renderPlan, selectProjects } from '../scripts/e2e-delegate/plan.mjs';
import { PROJECTS, projectSettings, RECORD_MODE_PROJECTS, recordModeOf } from '../scripts/e2e-delegate/projects.mjs';
import { fingerprintFile, RECORD_MODES_CAP_USD, resolveCap } from '../scripts/e2e-delegate/report.mjs';
import { claudeEnv } from '../scripts/e2e-delegate/session.mjs';
import { readRecordArtifacts } from '../scripts/e2e-delegate/verify.mjs';
import { createWorkspace, disposeWorkspace, fetchKeptRefs, keptSummary } from '../scripts/e2e-delegate/workspace.mjs';
import { parsePr } from '../skills/lantern-setup/scripts/prs.mjs';
import { readRecordMode, RECORD_MODES } from '../skills/lantern-sync/scripts/record-mode.mjs';

const dirs: string[] = [];
const cleanups: Array<() => unknown> = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const fn of cleanups.splice(0)) await fn();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function tmp(prefix = 'e2e-record-modes-') {
  const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), prefix));
  dirs.push(d);
  return d;
}

const line = (...blocks: object[]) => JSON.stringify({ message: { content: blocks } });
const toolUse = (id: string, name: string, input: object) => ({ type: 'tool_use', id, name, input });
const toolResult = (id: string, content: string) => ({ type: 'tool_result', tool_use_id: id, content, is_error: false });
const SKILLS = '/p/.claude/skills';
const SYNC = `${SKILLS}/lantern-sync/scripts/sync.mjs`;

const statusOutput = (mode: string, rulesMode = mode) =>
  `lantern-sync status: 12 records; drift: 0 changed, 0 new/unmapped, 0 gone\nrecord-mode: ${mode}\nrecord-rules: ${SKILLS}/lantern-sync/record/${rulesMode}.md\nchange set main...HEAD (merge-base abc): +0 ~0 -0\n`;
const statusCall = (output: string, id = 's1') => [line(toolUse(id, 'Bash', { command: `node ${SYNC} status --base main` })), line(toolResult(id, output))];
const readRules = (mode: string, input: object = {}) => line(toolUse(`rules-${mode}`, 'Read', { file_path: `${SKILLS}/lantern-sync/record/${mode}.md`, ...input }));

const delegate = (lines: string[]) => ({ id: 'd1', type: 'lantern-delegate-medium', lines });
const orchestrator = (lines: string[]) => ({ id: null, type: 'orchestrator', lines });

function writeTranscripts(specs: Array<{ id: string | null; type: string; lines: string[] }>) {
  const home = tmp('claude-home-');
  const cwd = path.join(tmp('lantern-e2e-'), 'projects', 'app');
  const sessionDir = path.join(home, cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  const sub = path.join(sessionDir, 'session-1', 'subagents');
  fs.mkdirSync(sub, { recursive: true });
  for (const s of specs) {
    const body = `${s.lines.join('\n')}\n`;
    if (s.id === null) fs.writeFileSync(path.join(sessionDir, 'session-1.jsonl'), body);
    else {
      fs.writeFileSync(path.join(sub, `agent-${s.id}.jsonl`), body);
      fs.writeFileSync(path.join(sub, `agent-${s.id}.meta.json`), JSON.stringify({ agentType: s.type }));
    }
  }
  return checks.loadTranscripts(home, cwd, 0);
}

const modes = [...RECORD_MODES] as string[];

describe('record-status', () => {
  it.each(modes)('passes when the delegate ran sync.mjs status and it showed record-mode %s with its rules file', (mode) => {
    const transcripts = writeTranscripts([delegate(statusCall(statusOutput(mode)))]);
    expect(checks.checkRecordStatus(transcripts, mode)).toMatchObject({ name: 'record-status', ok: true, hard: true });
  });

  it('fails when the output showed another mode than the project pins', () => {
    const transcripts = writeTranscripts([delegate(statusCall(statusOutput('flow')))]);
    expect(checks.checkRecordStatus(transcripts, 'ledger')).toMatchObject({ ok: false, reason: expect.stringContaining('the output showed flow') });
  });

  it('fails when record-rules names another mode file', () => {
    const transcripts = writeTranscripts([delegate(statusCall(statusOutput('ledger', 'flow')))]);
    expect(checks.checkRecordStatus(transcripts, 'ledger').ok).toBe(false);
  });

  it('fails when the delegate never ran status, ran another sync command, or the output has no record lines', () => {
    expect(checks.checkRecordStatus(writeTranscripts([delegate([line(toolUse('a', 'Bash', { command: 'ls' }))])]), 'flow').reason).toContain('never ran sync.mjs status');
    const verifyOnly = [line(toolUse('v', 'Bash', { command: `node ${SYNC} verify --base main` })), line(toolResult('v', 'GREEN'))];
    expect(checks.checkRecordStatus(writeTranscripts([delegate(verifyOnly)]), 'flow').ok).toBe(false);
    const bare = statusCall('lantern-sync status: 12 records; drift: 0 changed, 0 new/unmapped, 0 gone\n');
    expect(checks.checkRecordStatus(writeTranscripts([delegate(bare)]), 'flow').reason).toContain('no record-mode line');
  });

  it('fails when only the orchestrator ran status and when no delegate ran', () => {
    expect(checks.checkRecordStatus(writeTranscripts([orchestrator(statusCall(statusOutput('flow'))), delegate([])]), 'flow').ok).toBe(false);
    expect(checks.checkRecordStatus(writeTranscripts([orchestrator(statusCall(statusOutput('flow')))]), 'flow').reason).toContain('delegate never ran');
  });
});

describe('record-rules-read', () => {
  it.each(modes)('passes a %s delegate that read its own rules file in full and no other', (mode) => {
    const transcripts = writeTranscripts([delegate([...statusCall(statusOutput(mode)), readRules(mode)])]);
    expect(checks.checkRecordRulesRead(transcripts, mode)).toMatchObject({ name: 'record-rules-read', ok: true });
  });

  it('passes a full cat of the rules file', () => {
    const cat = line(toolUse('c', 'Bash', { command: `cat ${SKILLS}/lantern-sync/record/ledger.md` }));
    expect(checks.checkRecordRulesRead(writeTranscripts([delegate([...statusCall(statusOutput('ledger')), cat])]), 'ledger').ok).toBe(true);
  });

  it('fails a ledger delegate that read flow.md', () => {
    const transcripts = writeTranscripts([delegate([...statusCall(statusOutput('ledger')), readRules('flow')])]);
    const res = checks.checkRecordRulesRead(transcripts, 'ledger');
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('record-rules-wrong-mode record/flow.md');
    expect(res.reason).toContain('record-rules-not-read record/ledger.md');
  });

  it('fails a ledger delegate that read its own file and also both.md', () => {
    const transcripts = writeTranscripts([delegate([...statusCall(statusOutput('ledger')), readRules('ledger'), readRules('both')])]);
    expect(checks.checkRecordRulesRead(transcripts, 'ledger').reason).toBe('record-rules-wrong-mode record/both.md');
  });

  it('fails a partial read and a delegate that read no rules file', () => {
    const partial = writeTranscripts([delegate([...statusCall(statusOutput('both')), readRules('both', { limit: 20 })])]);
    expect(checks.checkRecordRulesRead(partial, 'both').reason).toBe('record-rules-partly-read record/both.md');
    const none = writeTranscripts([delegate(statusCall(statusOutput('flow')))]);
    expect(checks.checkRecordRulesRead(none, 'flow').reason).toBe('record-rules-not-read record/flow.md');
    const head = line(toolUse('h', 'Bash', { command: `head -20 ${SKILLS}/lantern-sync/record/flow.md` }));
    expect(checks.checkRecordRulesRead(writeTranscripts([delegate([...statusCall(statusOutput('flow')), head])]), 'flow').reason).toBe('record-rules-partly-read record/flow.md');
  });

  it('fails a delegate that never called sync.mjs, whatever it read', () => {
    const transcripts = writeTranscripts([delegate([readRules('flow')])]);
    expect(checks.checkRecordRulesRead(transcripts, 'flow').reason).toContain('never ran sync.mjs');
    expect(checks.checkRecordRulesRead(writeTranscripts([orchestrator([])]), 'flow').reason).toContain('delegate never ran');
  });
});

describe('record-handover-rules', () => {
  it.each(modes)('passes a %s orchestrator that read its rules file in full', (mode) => {
    const transcripts = writeTranscripts([orchestrator([...statusCall(statusOutput(mode)), readRules(mode)]), delegate([])]);
    expect(checks.checkRecordHandoverRules(transcripts, mode)).toMatchObject({ name: 'record-handover-rules', ok: true });
  });

  it('fails an orchestrator that read no rules file, a partial one or another mode file', () => {
    const none = writeTranscripts([orchestrator(statusCall(statusOutput('ledger')))]);
    expect(checks.checkRecordHandoverRules(none, 'ledger').reason).toBe('record-rules-not-read record/ledger.md');
    const partial = writeTranscripts([orchestrator([...statusCall(statusOutput('ledger')), readRules('ledger', { offset: 4 })])]);
    expect(checks.checkRecordHandoverRules(partial, 'ledger').reason).toBe('record-rules-partly-read record/ledger.md');
    const wrong = writeTranscripts([orchestrator([...statusCall(statusOutput('ledger')), readRules('ledger'), readRules('flow')])]);
    expect(checks.checkRecordHandoverRules(wrong, 'ledger').reason).toBe('record-rules-wrong-mode record/flow.md');
  });

  it('fails when there is no orchestrator transcript, and when it never ran sync.mjs', () => {
    expect(checks.checkRecordHandoverRules(writeTranscripts([delegate([])]), 'flow').reason).toContain('no orchestrator transcript');
    expect(checks.checkRecordHandoverRules(writeTranscripts([orchestrator([readRules('flow')])]), 'flow').reason).toContain('never ran sync.mjs');
  });
});

describe('skill-use-gate under a project record mode', () => {
  const reads = (mode: string) => [
    ...statusCall(statusOutput(mode)),
    ...['lantern-commit', 'lantern-no-comments', 'lantern-local-loop'].map((name) => line(toolUse(name, 'Read', { file_path: `${SKILLS}/${name}/SKILL.md` }))),
  ];

  it('holds the delegate to the rules file of its own mode, not the one of the harness config', () => {
    const own = writeTranscripts([delegate([...reads('ledger'), readRules('ledger')])]);
    expect(checks.checkSkillUseGate(own, [], [], 'ledger').ok).toBe(true);
    const wrong = writeTranscripts([delegate([...reads('ledger'), readRules('flow')])]);
    expect(checks.checkSkillUseGate(wrong, [], [], 'ledger')).toMatchObject({ ok: false, reason: expect.stringContaining('record-rules-wrong-mode') });
    expect(checks.checkSkillUseGate(own, [], [], 'flow').ok).toBe(true);
    expect(checks.checkSkillUseGate(wrong, [], [], 'flow')).toMatchObject({ ok: false, reason: expect.stringContaining('record-rules-wrong-mode record/flow.md') });
  });
});

const HEAD = 'a'.repeat(40);
const FILES = ['src.mjs', 'src.test.mjs'];

function recordText({ guide = true, reasons = false, order = true, flow = true } = {}) {
  const lines = ['lantern-pr 1', '# 7', '#title feat: rename a todo', '#url https://bitbucket.org/e2e/todo/pull-requests/7', '#branch feat/rename-todo', '#base main', '#opened 2026-12-08', `#head ${HEAD}`];
  lines.push(...FILES.map((file) => `~ ${file}`));
  if (reasons) lines.push(...FILES.map((file) => `#reason ${file} A todo can now be renamed through ${file}`));
  if (order) lines.push(...FILES.map((file) => `#order ${file}`));
  if (flow) lines.push('#story A todo is renamed', '#step actor A user', '#step action renames item 2', '#step subject the todo list', '#below consequence the text was fixed => the text can change');
  if (guide) lines.push('#guide A todo can be renamed.', '#risk low One pure function and its test.', '#gstep careful The rename rule', '#gwhy Everything else calls this, and it must leave the other todos alone.', ...FILES.map((file) => `#ghunk ${file}`));
  return `${lines.join('\n')}\n`;
}

const parsed = (options?: Parameters<typeof recordText>[0]) => {
  const record = parsePr(recordText(options), '.lantern/prs/7.pr');
  expect(record.errors).toEqual([]);
  return record;
};
const green = { status: 0, stdout: 'lantern-sync check-facts (base main): GREEN\n', stderr: '' };
const red = { status: 1, stdout: 'lantern-sync check-facts (base main): RED, 1 problem(s)\n  .lantern/prs/7.facts: fact a has no code anchor\n', stderr: '' };

describe('record-shape', () => {
  it('passes a flow record with a guide, order and flow and no facts file', () => {
    expect(checks.checkRecordShape('flow', { record: parsed(), factsFiles: [], factsCheck: null })).toMatchObject({ name: 'record-shape', ok: true, hard: true });
  });

  it('passes a ledger record with per-file reasons, order, flow, valid facts and no guide', () => {
    const res = checks.checkRecordShape('ledger', { record: parsed({ guide: false, reasons: true }), factsFiles: ['7.facts'], factsCheck: green });
    expect(res).toMatchObject({ ok: true, reason: 'ledger: the record carries per-file reasons, order, flow, valid .facts' });
  });

  it('passes a both record with a guide, order, flow and valid facts', () => {
    expect(checks.checkRecordShape('both', { record: parsed(), factsFiles: ['7.facts'], factsCheck: green }).ok).toBe(true);
  });

  it('fails a ledger record that wrote a guide and no facts', () => {
    const res = checks.checkRecordShape('ledger', { record: parsed({ guide: true, reasons: true }), factsFiles: [], factsCheck: null });
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('has a guide, which this mode does not write');
    expect(res.reason).toContain('no 7.facts next to the record');
  });

  it('fails a ledger record with facts that check-facts rejects, or without reasons', () => {
    const rejected = checks.checkRecordShape('ledger', { record: parsed({ guide: false, reasons: true }), factsFiles: ['7.facts'], factsCheck: red });
    expect(rejected.reason).toContain('check-facts is not green: .lantern/prs/7.facts: fact a has no code anchor');
    const unexplained = checks.checkRecordShape('ledger', { record: parsed({ guide: false, reasons: false }), factsFiles: ['7.facts'], factsCheck: green });
    expect(unexplained.reason).toContain('no reason for src.mjs, src.test.mjs');
  });

  it('fails a flow record that carries facts or no guide', () => {
    expect(checks.checkRecordShape('flow', { record: parsed(), factsFiles: ['7.facts'], factsCheck: null }).reason).toContain('has 7.facts, which this mode does not write');
    expect(checks.checkRecordShape('flow', { record: parsed({ guide: false, reasons: true }), factsFiles: [], factsCheck: null }).reason).toContain('no guide');
  });

  it('fails a both record missing its guide or its facts', () => {
    expect(checks.checkRecordShape('both', { record: parsed({ guide: false, reasons: true }), factsFiles: ['7.facts'], factsCheck: green }).reason).toContain('no guide');
    expect(checks.checkRecordShape('both', { record: parsed(), factsFiles: [], factsCheck: null }).reason).toContain('no 7.facts next to the record');
    expect(checks.checkRecordShape('both', { record: parsed(), factsFiles: ['7.facts'], factsCheck: red }).ok).toBe(false);
  });

  it.each(modes)('fails a %s record with no review order and no flow', (mode) => {
    const record = parsed({ guide: mode !== 'ledger', reasons: mode === 'ledger', order: false, flow: false });
    const res = checks.checkRecordShape(mode, { record, factsFiles: mode === 'flow' ? [] : ['7.facts'], factsCheck: green });
    expect(res.reason).toContain('no review order position for src.mjs, src.test.mjs');
    expect(res.reason).toContain('no flow');
  });

  it('fails when the branch carries no record', () => {
    expect(checks.checkRecordShape('flow', { record: null, factsFiles: [], factsCheck: null })).toMatchObject({ ok: false, reason: 'flow: the pushed branch carries no record' });
  });
});

describe('reading the record off a clone', () => {
  it('finds the record of the branch and the facts files beside it', () => {
    const root = tmp();
    fs.mkdirSync(path.join(root, '.lantern', 'prs'), { recursive: true });
    fs.writeFileSync(path.join(root, '.lantern', 'prs', '7.pr'), recordText());
    fs.writeFileSync(path.join(root, '.lantern', 'prs', '7.facts'), 'lantern-facts 1\n');
    const found = readRecordArtifacts(root, 'feat/rename-todo');
    expect(found.record?.id).toBe('7');
    expect(found.factsFiles).toEqual(['7.facts']);
    expect(readRecordArtifacts(root, 'feat/other').record).toBeNull();
    expect(readRecordArtifacts(tmp(), 'feat/rename-todo')).toEqual({ record: null, factsFiles: [] });
  });
});

describe('the record-mode variant of the plan and the workspace', () => {
  it('parses --record-modes and selects one project per mode', () => {
    expect(parseArgs(['--', '--record-modes', '--dry-run'], {})).toMatchObject({ recordModes: true, dryRun: true });
    expect(parseArgs([], {}).recordModes).toBe(false);
    const projects = selectProjects(null, true);
    expect(projects.map((p: { recordMode: string }) => p.recordMode)).toEqual(modes);
    expect(new Set(projects.map((p: { name: string }) => p.name)).size).toBe(3);
    expect(selectProjects(['todo-ledger'], true).map((p: { name: string }) => p.name)).toEqual(['todo-ledger']);
    expect(() => selectProjects(['todo-cli'], true)).toThrow(/todo-flow/);
    expect(PROJECTS.every((p: object) => recordModeOf(p) === 'flow')).toBe(true);
  });

  it('uses the same cheap project for the three modes and no extras', () => {
    for (const p of RECORD_MODE_PROJECTS) {
      expect(p).toMatchObject({ language: 'JavaScript', task: PROJECTS[0].task, files: PROJECTS[0].files });
      expect(p.delegateExtras ?? []).toEqual([]);
      expect(p.orchestratorExtras ?? []).toEqual([]);
    }
  });

  it('prints the three-project plan with the modes, the record checks, the estimate and a cap of 9', () => {
    const { text, cap } = renderPlan({ env: {}, projects: selectProjects(null, true), claudeBin: 'claude', recordModes: true });
    expect(cap).toBe(RECORD_MODES_CAP_USD);
    for (const mode of modes) expect(text).toContain(`todo-${mode} (JavaScript, record mode ${mode})`);
    for (const name of ['record-status', 'record-rules-read', 'record-shape', 'record-handover-rules', 'LANTERN_RECORD_MODE']) expect(text).toContain(name);
    expect(text).toContain('projects (3):');
    expect(text).toContain('estimated cost: about $6.00');
    expect(renderPlan({ env: { E2E_MAX_USD: '5' }, projects: selectProjects(null, true), claudeBin: 'claude', recordModes: true }).cap).toBe(5);
    expect(renderPlan({ env: {}, projects: selectProjects(null), claudeBin: 'claude' }).text).not.toContain('record-shape');
    expect(resolveCap({})).toBe(12);
  });

  it('dry run of the variant exits 0 without spawning claude', async () => {
    const out: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...a) => void out.push(a.join(' ')));
    expect(await main(['--record-modes', '--dry-run'], { CLAUDE_BIN: '/definitely/not/claude' })).toBe(0);
    expect(out.join('\n')).toContain('record-mode variant');
    expect(out.join('\n')).toContain('no claude session was started');
  });

  it('pins the mode in the project settings env only for a record-mode project', () => {
    const base = { redirectFetch: '/r.mjs', fakeSsh: '/s.sh', remotesDir: '/remotes', mockPort: 1, credentialSocket: '/sock' };
    expect(projectSettings({ ...base, recordMode: 'ledger' }).env.LANTERN_RECORD_MODE).toBe('ledger');
    expect(projectSettings(base).env).not.toHaveProperty('LANTERN_RECORD_MODE');
    expect(claudeEnv({ LANTERN_RECORD_MODE: 'both', KEEP: 'y' })).toEqual({ KEEP: 'y' });
  });

  it('builds three projects each pinned to its mode, with their own homes, and leaves the real extensions file alone', async () => {
    const realHome = tmp('real-home-');
    fs.mkdirSync(path.join(realHome, '.claude'));
    const realFile = path.join(realHome, '.claude', 'lantern-extensions.json');
    fs.writeFileSync(realFile, JSON.stringify({ record: 'both', delegate: ['real-one'] }));
    const before = fingerprintFile(realFile);
    const ws = await createWorkspace(RECORD_MODE_PROJECTS, { install: () => {}, projectsHome: tmp('claude-home-'), realHome });
    cleanups.push(() => disposeWorkspace(ws, { keep: false, projectsHome: tmp('claude-home-') }));
    expect(new Set(ws.projects.map((p: { home: string }) => p.home)).size).toBe(3);
    for (const p of ws.projects) {
      const settings = JSON.parse(fs.readFileSync(path.join(p.dir, '.claude', 'settings.local.json'), 'utf8'));
      expect(settings.env.LANTERN_RECORD_MODE).toBe(p.recordMode);
      expect(readRecordMode({ home: p.home, env: settings.env })).toBe(p.recordMode);
      expect(readRecordMode({ home: p.home, env: {} })).toBe('flow');
    }
    expect(fingerprintFile(realFile)).toBe(before);
  }, 60000);

  it('lists the kept projects with their modes and fetches the branches pushed to their remotes', async () => {
    const ws = await createWorkspace([RECORD_MODE_PROJECTS[1]], { install: () => {}, projectsHome: tmp('claude-home-'), realHome: tmp('real-home-') });
    cleanups.push(() => disposeWorkspace(ws, { keep: false, projectsHome: tmp('claude-home-') }));
    const [project] = ws.projects;
    expect(keptSummary(ws)).toEqual([`kept ${ws.root}`, `  todo-ledger (record mode ledger): ${project.dir}`]);
    const clone = path.join(tmp(), 'clone');
    const git = (cwd: string, ...args: string[]) => spawnSync('git', args, { cwd, encoding: 'utf8' });
    expect(git(path.dirname(clone), 'clone', '-q', project.bare, clone).status).toBe(0);
    git(clone, 'checkout', '-q', '-b', 'feat/rename-todo');
    git(clone, '-c', 'user.name=t', '-c', 'user.email=t@example.test', 'commit', '-q', '--allow-empty', '-m', 'feat: rename');
    expect(git(clone, 'push', '-q', 'origin', 'feat/rename-todo').status).toBe(0);
    expect(git(project.dir, 'branch', '-r').stdout).not.toContain('feat/rename-todo');
    fetchKeptRefs(ws);
    expect(git(project.dir, 'branch', '-r').stdout).toContain('origin/feat/rename-todo');
  }, 60000);
});
