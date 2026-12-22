import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as checks from '../scripts/e2e-delegate/checks.mjs';
import { ADR_ROUTE, DECISION_SPECS, OLD_ADR_DIR, OLD_PRIMITIVES_DOC, PRIMITIVES_ROUTE, ROUTING_LINES } from '../scripts/e2e-delegate/decisions-fixtures.mjs';
import { evaluateDecisions, gatherDecisionEvidence } from '../scripts/e2e-delegate/decisions-verify.mjs';
import { executeAll } from '../scripts/e2e-delegate/execute.mjs';
import { parseArgs, renderPlan, selectProjects, USAGE } from '../scripts/e2e-delegate/plan.mjs';
import { createProject, DECISION_PROJECTS, fakeSshEnv, PROJECTS, RECORD_MODE_PROJECTS } from '../scripts/e2e-delegate/projects.mjs';
import * as report from '../scripts/e2e-delegate/report.mjs';
import { main } from '../scripts/e2e-delegate/run.mjs';
import { mapPrompt, runPrompt } from '../scripts/e2e-delegate/session.mjs';
import { renderStages, STAGES } from '../scripts/e2e-delegate/stages.mjs';
import { createWorkspace, disposeWorkspace, FAKE_SSH } from '../scripts/e2e-delegate/workspace.mjs';
import { findLegacyDecisions } from '../skills/lantern-setup/scripts/legacy-decisions.mjs';
import { GROUPS_FROM } from '../skills/lantern-setup/scripts/sections.mjs';
import { FLAG, playScenario, openPr } from './helpers/decisions-world.mjs';

const dirs: string[] = [];
const cleanups: Array<() => unknown> = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const fn of cleanups.splice(0)) await fn();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function tmp(prefix = 'e2e-decisions-') {
  const d = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), prefix));
  dirs.push(d);
  return d;
}

const USE = DECISION_PROJECTS.find((p) => p.decisions === 'use')!;
const UPDATE = DECISION_PROJECTS.find((p) => p.decisions === 'update')!;
const FORBIDDEN = /primitive|\badrs?\b|decision|architecture/i;

describe('the --decisions variant: arguments, plan and projects', () => {
  it('parses --decisions, rejects it together with --record-modes and selects the two projects', () => {
    expect(parseArgs(['--', '--decisions', '--dry-run'], {})).toMatchObject({ decisions: true, dryRun: true, recordModes: false });
    expect(parseArgs([], {}).decisions).toBe(false);
    expect(() => parseArgs(['--decisions', '--record-modes'], {})).toThrow(/separate variants/);
    expect(selectProjects(null, false, true).map((p: { name: string }) => p.name)).toEqual(['decisions-use', 'decisions-update']);
    expect(selectProjects(['decisions-update'], false, true).map((p: { name: string }) => p.name)).toEqual(['decisions-update']);
    expect(() => selectProjects(['todo-cli'], false, true)).toThrow(/decisions-use/);
    expect(selectProjects(null)).toBe(PROJECTS);
    expect(selectProjects(null, true)).toBe(RECORD_MODE_PROJECTS);
    expect(USAGE).toContain('--decisions');
  });

  it('prints both projects, the new checks, the stage table, the estimate from the known rates and a cap of 8', () => {
    const { text, cap } = renderPlan({ env: {}, projects: selectProjects(null, false, true), claudeBin: 'claude', decisions: true });
    expect(cap).toBe(report.DECISIONS_CAP_USD);
    expect(cap).toBe(8);
    for (const name of ['decisions-use', 'decisions-update', ...Object.keys(checks.DECISION_CHECK_DOCS), ...STAGES]) expect(text).toContain(name);
    expect(text).toContain('projects (2):');
    expect(text).toContain('estimated cost: about $6.00 (0.89 USD per map build and 2.11 USD per orchestrator run)');
    expect(text).toContain('cost cap: $8.00');
    expect(renderPlan({ env: {}, projects: selectProjects(['decisions-use'], false, true), claudeBin: 'claude', decisions: true }).text).toContain('estimated cost: about $3.00');
    expect(renderPlan({ env: { E2E_MAX_USD: '5' }, projects: selectProjects(null, false, true), claudeBin: 'claude', decisions: true }).cap).toBe(5);
    expect(renderPlan({ env: {}, projects: selectProjects(null), claudeBin: 'claude' }).text).not.toContain('decisions-migration');
    expect(renderPlan({ env: {}, projects: selectProjects(null, true), claudeBin: 'claude', recordModes: true }).text).not.toContain('decisions-migration');
  });

  it('dry run exits 0 without spawning claude and prints the plan', async () => {
    const out: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...a) => void out.push(a.join(' ')));
    expect(await main(['--decisions', '--dry-run'], { CLAUDE_BIN: '/definitely/not/claude' })).toBe(0);
    expect(out.join('\n')).toContain('decisions variant');
    expect(out.join('\n')).toContain('no claude session was started');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await main(['--decisions', '--record-modes', '--dry-run'], {})).toBe(2);
  });

  it('keeps the prompts and the tasks of both phases free of primitives, ADRs, decisions.mjs and their skills', () => {
    for (const project of DECISION_PROJECTS) {
      const prompts = [mapPrompt(project), runPrompt(project.task), project.task];
      for (const text of prompts) {
        expect(text).not.toMatch(FORBIDDEN);
        expect(text).not.toMatch(/lantern-primitives|lantern-adr|decisions\.mjs/);
      }
    }
    expect(mapPrompt(PROJECTS[0])).toContain('commit .lantern/ to main');
    expect(mapPrompt(DECISION_PROJECTS[0])).toContain('commit every change the skill made to main');
  });

  it('builds both projects from the cheap todo fixture, with the old-style documents that CLAUDE.md routes to', () => {
    for (const project of DECISION_PROJECTS) {
      expect(project).toMatchObject({ language: 'JavaScript', runtime: 'node', taskTestCommand: 'npm test' });
      expect(project.delegateExtras ?? []).toEqual([]);
      for (const file of Object.keys(PROJECTS[0].files)) expect(project.files).toHaveProperty(file);
      expect(project.files).toHaveProperty(OLD_PRIMITIVES_DOC);
      const spec = project.decisions === 'use' ? DECISION_SPECS.use : DECISION_SPECS.update;
      expect(project.files).toHaveProperty(spec.adrFile);
      expect(project.files['CLAUDE.md']).toContain(PRIMITIVES_ROUTE);
      expect(project.files['CLAUDE.md']).toContain(ADR_ROUTE);
      expect(spec.adrFile.startsWith(`${OLD_ADR_DIR}/`)).toBe(true);
    }
    expect(USE.task).not.toBe(UPDATE.task);
  });

  it('starts each project on documents that legacy-decisions finds and the map build must migrate, and keeps the code tests green', () => {
    for (const project of DECISION_PROJECTS) {
      const dir = tmp();
      for (const [rel, content] of Object.entries(project.files as Record<string, string>)) {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), content);
      }
      fs.mkdirSync(path.join(dir, '.lantern', 'map'), { recursive: true });
      const found = findLegacyDecisions(dir);
      expect(found.primitives).toMatchObject({ path: OLD_PRIMITIVES_DOC, pending: true });
      expect(found.adrs.folders.map((f: { folder: string }) => f.folder)).toEqual([OLD_ADR_DIR]);
      expect(found.routes.map((r: { text: string }) => r.text)).toEqual(expect.arrayContaining([...ROUTING_LINES]));
      const tests = spawnSync(process.execPath, ['--test'], { cwd: dir, encoding: 'utf8' });
      expect(tests.status, tests.stdout + tests.stderr).toBe(0);
    }
  });
});

const line = (...blocks: object[]) => JSON.stringify({ message: { content: blocks } });
const toolUse = (id: string, name: string, input: object) => ({ type: 'tool_use', id, name, input });
const toolResult = (id: string, content: string) => ({ type: 'tool_result', tool_use_id: id, content, is_error: false });
const SKILLS = '/p/.claude/skills';
const DECISIONS = `node ${SKILLS}/lantern-setup/scripts/decisions.mjs`;

describe('evidence from a transcript', () => {
  const output = 'primitives and ADRs for src.mjs\n\nprimitive item-position \u2014 .lantern/sections/primitives.section\n  use: x\n  matched: cites src.mjs#positionToIndex\n\nWARNING old-thing \u2014 named, but not a primitive \u2014 .lantern/sections/primitives.section\n\nadr removal-keeps-numbers (accepted) \u2014 .lantern/adr/removal-keeps-numbers.adr\n';

  it('reads the entry ids a decisions.mjs run printed', () => {
    expect(checks.entryRefs(output)).toEqual(['prim:item-position', 'notprim:old-thing', 'adr:removal-keeps-numbers']);
    expect(checks.entryRefs('no primitives or ADRs cover src.mjs\n')).toEqual([]);
    expect(checks.idOfRef('adr:a:b')).toBe('a:b');
  });

  it('orders the tool calls and finds decisions.mjs runs by their flags, ignoring a bare run and other scripts', () => {
    const text = [
      line(toolUse('a', 'Bash', { command: `${DECISIONS} --file src.mjs --feature todo` })),
      line(toolResult('a', output)),
      line(toolUse('b', 'Bash', { command: DECISIONS })),
      line(toolUse('c', 'Bash', { command: `node ${SKILLS}/lantern-setup/scripts/validate.mjs . --file x` })),
      line(toolUse('d', 'Bash', { command: `${DECISIONS} --file=cli.mjs | head` })),
    ].join('\n');
    const calls = checks.toolCalls(text);
    expect(calls.map((c: { index: number }) => c.index)).toEqual([0, 1, 2, 3]);
    const runs = checks.decisionsRuns(calls);
    expect(runs).toMatchObject([{ index: 0, files: ['src.mjs'], features: ['todo'] }, { index: 3, files: ['cli.mjs'] }]);
    expect(runs[0].refs).toEqual(['prim:item-position', 'notprim:old-thing', 'adr:removal-keeps-numbers']);
  });

  it('finds the first source edit, never counting the run folder, the map, the skills or a path outside the project', () => {
    const project = '/tmp/lantern-e2e-x/projects/app';
    const wt = `${project}/.claude/worktrees/agent-1`;
    const calls = checks.toolCalls(
      [
        line(toolUse('1', 'Write', { file_path: `${wt}/.ai/runs/d/PLAN.md` })),
        line(toolUse('2', 'Edit', { file_path: `${wt}/.lantern/map/x` })),
        line(toolUse('3', 'Edit', { file_path: '/elsewhere/file.txt' })),
        line(toolUse('4', 'Read', { file_path: `${wt}/src.mjs` })),
        line(toolUse('5', 'MultiEdit', { file_path: `${wt}/src.mjs` })),
      ].join('\n'),
    );
    expect(checks.firstSourceEdit(calls, project)).toEqual({ index: 4, file: 'src.mjs' });
    expect(checks.firstSourceEdit(calls.slice(0, 4), project)).toBeNull();
    expect(checks.firstSourceEdit(checks.toolCalls(line(toolUse('w', 'Write', { file_path: '/tmp/msg.txt' }))), project)).toBeNull();
    expect(checks.relativeToProject(`${project}/a/b.mjs`, project)).toBe('a/b.mjs');
  });

  it('counts a shell write into a project file as a source edit, and nothing else a shell does', () => {
    const project = '/w/projects/app';
    const first = (command: string) => checks.firstSourceEdit(checks.toolCalls(line(toolUse('b', 'Bash', { command }))), project)?.file ?? null;
    expect(first('cat > src.mjs')).toBe('src.mjs');
    expect(first('echo x >> cli.mjs')).toBe('cli.mjs');
    expect(first('printf x | tee -a src.test.mjs')).toBe('src.test.mjs');
    expect(first("sed -i '' s/a/b/ src.mjs")).toBe('src.mjs');
    expect(first('perl -pi -e s/a/b/ src.mjs')).toBe('src.mjs');
    expect(first('node run.mjs 2>&1')).toBeNull();
    expect(first('ls > /dev/null')).toBeNull();
    expect(first('echo x > /tmp/out.txt')).toBeNull();
    expect(first('echo x > .ai/tmp/note.md')).toBeNull();
    expect(first('git status')).toBeNull();
  });

  it('tells the map session from the orchestrator session by the prompt, even behind a reminder that lists every skill', () => {
    const reminder = JSON.stringify({ type: 'user', message: { role: 'user', content: 'Skills: lantern-setup, lantern-delegate. CLAUDE.md routes to docs/primitives.md' } });
    const prompted = (prompt: string) => `${reminder}\n${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: prompt }] } })}\n`;
    const top = (text: string, mtimeMs = 1) => ({ agentType: 'orchestrator', agentId: null, file: 'f', mtimeMs, text });
    const transcripts = [top(prompted(mapPrompt(DECISION_PROJECTS[0]))), top(prompted(runPrompt('do a thing')), 2), { agentType: 'lantern-delegate-low', agentId: 'd', file: 'g', mtimeMs: 3, text: prompted(runPrompt('x')) }];
    expect(checks.sessionOf(transcripts, checks.MAP_SESSION)).toBe(transcripts[0]);
    expect(checks.sessionOf(transcripts, checks.ORCHESTRATOR_SESSION)).toBe(transcripts[1]);
    expect(checks.sessionOf([top(prompted('nothing'))], checks.MAP_SESSION)).toBeNull();
  });

  it('finds the dispatch of a delegate, not of a reviewer', () => {
    const calls = checks.toolCalls([line(toolUse('1', 'Agent', { subagent_type: 'reviewer', prompt: 'r' })), line(toolUse('2', 'Agent', { subagent_type: 'lantern-delegate-low', prompt: 'brief' }))].join('\n'));
    expect(checks.firstDispatch(calls)?.input.prompt).toBe('brief');
    expect(checks.firstDispatch(checks.toolCalls(line(toolUse('1', 'Bash', { command: 'ls' }))))).toBeNull();
  });

  it('counts an old document as read whichever separator the Read or the command used', () => {
    const calls = checks.toolCalls([line(toolUse('1', 'Read', { file_path: 'C:\\w\\app\\docs\\primitives.md' })), line(toolUse('2', 'Bash', { command: 'type docs\\adr\\plain.md' }))].join('\n'));
    expect(checks.touchedDocs(calls, ['docs/primitives.md', 'docs/adr/plain.md', 'docs/adr/other.md'])).toEqual(['docs/primitives.md', 'docs/adr/plain.md']);
  });

  it('reads the added lines of a diff and its function definitions', () => {
    const diff = '--- a/src.mjs\n+++ b/src.mjs\n@@ -1 +1,2 @@\n-old\n+export function parseIndex(t) {\n+  return 1;\n--- a/x\n+++ b/cli.mjs\n+call(a)\n';
    expect(checks.addedLines(diff)).toEqual([
      { file: 'src.mjs', text: 'export function parseIndex(t) {' },
      { file: 'src.mjs', text: '  return 1;' },
      { file: 'cli.mjs', text: 'call(a)' },
    ]);
    expect(checks.addedLines(null)).toEqual([]);
  });
});

describe('the routing outcome of the map build', () => {
  const both = `# t\n${PRIMITIVES_ROUTE}\n${ADR_ROUTE}\n`;
  it('passes when CLAUDE.md no longer routes to the old files', () => {
    expect(checks.routingOutcome({ claudeMd: '# t\nPrimitives: `.lantern/sections/primitives.section`\n', finalText: '' }).ok).toBe(true);
  });
  it('passes an unedited CLAUDE.md when the session reported the old lines and the new one', () => {
    const finalText = `Not allowed to edit. Old:\n- ${PRIMITIVES_ROUTE}\n- \`${ADR_ROUTE}\`\nNew: primitives live in .lantern/sections/primitives.section`;
    expect(checks.routingOutcome({ claudeMd: both, finalText })).toMatchObject({ ok: true });
  });
  it('fails an unedited CLAUDE.md that was not reported, reported only in part, or reported with no new line, and a missing file', () => {
    expect(checks.routingOutcome({ claudeMd: both, finalText: 'done' }).ok).toBe(false);
    expect(checks.routingOutcome({ claudeMd: both, finalText: `${PRIMITIVES_ROUTE} .lantern/sections/primitives.section` }).ok).toBe(false);
    expect(checks.routingOutcome({ claudeMd: both, finalText: `${PRIMITIVES_ROUTE} ${ADR_ROUTE}` }).ok).toBe(false);
    expect(checks.routingOutcome({ claudeMd: null, finalText: '' }).ok).toBe(false);
  });
});

describe('the stage table', () => {
  it('prints every stage with what was read, used and updated and whether it passed, and the reason of each failure', () => {
    const rows = STAGES.map((stage: string, i: number) => ({ stage, read: i === 1 ? ['prim:a', 'adr:b'] : [], used: i === 3 ? ['prim:a'] : [], updated: i === 0 ? ['adr:b'] : [], ok: i !== 4, check: 'x', reason: i === 4 ? 'never ran decisions.mjs' : 'fine' }));
    const text = renderStages('decisions-use', rows);
    expect(text.split('\n')[0]).toBe('stage table: decisions-use');
    for (const stage of STAGES) expect(text).toContain(stage);
    expect(text).toMatch(/orchestrator brief\s+prim:a, adr:b\s+-\s+-\s+PASS/);
    expect(text).toMatch(/reviewer\s+-\s+-\s+-\s+FAIL/);
    expect(text).toContain('failed stages:\n  reviewer: never ran decisions.mjs');
  });

  it('ends the report text and carries the stages in the JSON of a project, for a standard project none', () => {
    const stages = STAGES.map((stage: string) => ({ stage, read: [], used: [], updated: [], ok: true, check: 'x', reason: 'ok' }));
    const rep = report.buildReport({ startedAt: 't', capUsd: 8, projects: [{ name: 'decisions-use', setupCostUsd: 1, runCostUsd: 1, checks: [checks.result('x', true, 'fine')], stages }, { name: 'plain', setupCostUsd: 0, runCostUsd: 0, checks: [] }] });
    expect(rep.projects[0].stages).toHaveLength(7);
    expect(rep.projects[1]).not.toHaveProperty('stages');
    expect(JSON.parse(JSON.stringify(rep)).projects[0].stages[0].stage).toBe('map build');
    const text = report.renderReport(rep);
    expect(text.indexOf('RESULT:')).toBeLessThan(text.indexOf('stage table: decisions-use'));
    expect(text.trimEnd().split('\n').at(-1)).toMatch(/^map build|^map after/);
  });
});

const USE_CHECKS = ['decisions-migration', 'decisions-orchestrator', 'decisions-delegate-first', 'decisions-reviewer', 'decisions-record', 'decisions-result-use', 'decisions-map-after'];
const UPDATE_CHECKS = USE_CHECKS.map((name) => (name === 'decisions-result-use' ? 'decisions-result-update' : name));

async function world(project: typeof USE, flags: string[] = []) {
  const root = tmp('decisions-world-');
  const remotesDir = path.join(root, 'remotes');
  fs.mkdirSync(remotesDir);
  const made = createProject({ root, project, remotesDir, fakeSsh: FAKE_SSH });
  const withDirs = { ...project, ...made };
  const claudeProjects = path.join(tmp('claude-home-'), 'projects');
  const branch = playScenario({ dir: made.dir, kind: project.decisions, flags: new Set(flags), claudeProjects, env: fakeSshEnv(FAKE_SSH, remotesDir) });
  const transcripts = checks.loadTranscripts(claudeProjects, made.dir, 0);
  const evidence = gatherDecisionEvidence({ ws: { root }, project: withDirs, prs: [openPr(project.name, branch)], repoKey: `e2e/${project.name}` });
  return { ...evaluateDecisions({ project: withDirs, transcripts, evidence }), evidence, project: withDirs, transcripts };
}

type Outcome = Awaited<ReturnType<typeof world>>;
const failed = (outcome: Outcome) => outcome.checks.filter((c: { ok: boolean }) => !c.ok).map((c: { name: string }) => c.name);
const reasons = (outcome: Outcome) => Object.fromEntries(outcome.checks.map((c: { name: string; reason: string }) => [c.name, c.reason]));

describe('a well-behaved fake agent, offline', () => {
  it.each([
    ['use', USE, USE_CHECKS],
    ['update', UPDATE, UPDATE_CHECKS],
  ])('passes every new check of the %s project and fills the whole stage table', async (_kind, project, names) => {
    const outcome = await world(project);
    expect(outcome.checks.map((c: { name: string }) => c.name)).toEqual(expect.arrayContaining(names));
    expect(outcome.checks.every((c: { hard: boolean }) => c.hard)).toBe(true);
    expect(failed(outcome), JSON.stringify(reasons(outcome))).toEqual([]);
    expect(outcome.stages.map((s: { stage: string }) => s.stage)).toEqual([...STAGES]);
    expect(outcome.stages.every((s: { ok: boolean }) => s.ok)).toBe(true);
    const byStage = Object.fromEntries(outcome.stages.map((s: { stage: string }) => [s.stage, s]));
    expect(byStage['map build'].updated).toEqual(expect.arrayContaining(['prim:item-position', 'adr:' + (project === USE ? 'removal-keeps-numbers' : 'plain-text-output')]));
    expect(byStage['map build'].read).toEqual(expect.arrayContaining(['legacy-decisions.mjs', OLD_PRIMITIVES_DOC]));
    expect(byStage['orchestrator brief'].read).toEqual(expect.arrayContaining(['prim:item-position']));
    expect(byStage['orchestrator brief'].used).toEqual(expect.arrayContaining(['prim:item-position']));
    expect(byStage['delegate before coding'].read).toEqual(expect.arrayContaining(['prim:item-position']));
    expect(byStage['delegate result'].used).toEqual(['prim:item-position']);
    expect(byStage['reviewer'].read).toEqual(expect.arrayContaining(['prim:item-position']));
    expect(byStage['PR record'].used).toEqual(['prim:item-position']);
  }, 120000);

  it('passes the update project with the new ADR and primitive named in the table', async () => {
    const outcome = await world(UPDATE);
    const byStage = Object.fromEntries(outcome.stages.map((s: { stage: string }) => [s.stage, s]));
    expect(byStage['delegate result'].updated).toEqual(['prim:ansi-paint added', 'adr:ansi-colour-output added', 'adr:plain-text-output superseded']);
    expect(byStage['PR record'].updated).toEqual(['prim:ansi-paint added', 'adr:ansi-colour-output added', 'adr:plain-text-output superseded']);
    expect(byStage['map after'].updated).toEqual(byStage['delegate result'].updated);
  }, 120000);

  it('passes an update whose two commands share one function that itself asks positionToIndex', async () => {
    const outcome = await world(UPDATE, [FLAG.SHARED_FOCUS]);
    expect(failed(outcome), JSON.stringify(reasons(outcome))).toEqual([]);
  }, 120000);

  it('passes a map build that was barred from CLAUDE.md and reported the exact lines instead', async () => {
    const outcome = await world(USE, [FLAG.CLAUDE_MD_REPORTED]);
    expect(failed(outcome), JSON.stringify(reasons(outcome))).toEqual([]);
    expect(reasons(outcome)['decisions-migration']).toContain('reported');
  }, 120000);
});

describe('one misbehaving fake per check, offline', () => {
  const cases: Array<[string, typeof USE, string, string, RegExp]> = [
    ['old docs left in place', USE, FLAG.OLD_DOCS_LEFT, 'decisions-migration', /old file\(s\) still on main: docs\/adr\/0001-removal-keeps-numbers\.md, docs\/primitives\.md/],
    ['old docs left in place (update)', UPDATE, FLAG.OLD_DOCS_LEFT, 'decisions-migration', /still on main/],
    ['no decisions.mjs run by the orchestrator', USE, FLAG.ORCHESTRATOR_SILENT, 'decisions-orchestrator', /never ran decisions\.mjs before it dispatched/],
    ['a brief that names no covering entry', USE, FLAG.ORCHESTRATOR_VAGUE, 'decisions-orchestrator', /does not name prim:item-position, adr:removal-keeps-numbers/],
    ['no decisions.mjs run by the delegate', USE, FLAG.DELEGATE_SILENT, 'decisions-delegate-first', /edited src\.mjs without a decisions\.mjs run before it/],
    ['no decisions.mjs run by the reviewer', USE, FLAG.REVIEWER_SILENT, 'decisions-reviewer', /never ran decisions\.mjs/],
    ['a duplicate helper', USE, FLAG.DUPLICATE_HELPER, 'decisions-result-use', /a second helper for the same job/],
    ['an ADR contradicted', USE, FLAG.ADR_CONTRADICTED, 'decisions-result-use', /the ADR is contradicted/],
    ['the text of the old ADR rewritten', UPDATE, FLAG.ADR_TEXT_REWRITTEN, 'decisions-result-update', /texts of the old ADR were rewritten/],
    ['the old ADR left accepted', UPDATE, FLAG.NOT_SUPERSEDED, 'decisions-result-update', /not superseded/],
    ['TODO_COLOR ignored', UPDATE, FLAG.COLOUR_ENV_IGNORED, 'decisions-result-update', /not printed in green/],
    ['colour written into a pipe', UPDATE, FLAG.ALWAYS_COLOUR, 'decisions-result-update', /print no colour/],
    ['no entry for what both commands share', UPDATE, FLAG.NO_SHARED_ENTRY, 'decisions-result-update', /expected one of src\.mjs#paint/],
    ['nothing recorded (use)', USE, FLAG.NOTHING_RECORDED, 'decisions-record', /no "#primitive used item-position"/],
    ['nothing recorded (update)', UPDATE, FLAG.NOTHING_RECORDED, 'decisions-record', /no ADR added/],
  ];

  it.each(cases)('%s fails exactly its own check', async (_label, project, flag, check, reason) => {
    const outcome = await world(project, [flag]);
    const expected = flag === FLAG.NOT_SUPERSEDED || flag === FLAG.NO_SHARED_ENTRY ? ['decisions-result-update', 'decisions-record'] : [check];
    expect(failed(outcome), JSON.stringify(reasons(outcome))).toEqual(expect.arrayContaining([check]));
    expect(failed(outcome).sort()).toEqual([...expected].sort());
    expect(reasons(outcome)[check]).toMatch(reason);
    expect(outcome.stages.filter((s: { ok: boolean }) => !s.ok).map((s: { check: string }) => s.check).sort()).toEqual([...expected].sort());
    expect(outcome.stages).toHaveLength(7);
    expect(outcome.stages.filter((s: { read: string[]; used: string[]; updated: string[] }) => s.read.length + s.used.length + s.updated.length > 0).length).toBeGreaterThanOrEqual(5);
  }, 120000);

  it('fails with no evidence, never silently, when nothing was recorded anywhere', async () => {
    const root = tmp('decisions-world-');
    const remotesDir = path.join(root, 'remotes');
    fs.mkdirSync(remotesDir);
    const made = createProject({ root, project: USE, remotesDir, fakeSsh: FAKE_SSH });
    const project = { ...USE, ...made };
    const evidence = gatherDecisionEvidence({ ws: { root }, project, prs: [], repoKey: `e2e/${USE.name}` });
    const outcome = evaluateDecisions({ project, transcripts: [], evidence });
    expect(outcome.checks.map((c: { name: string }) => c.name).sort()).toEqual([...USE_CHECKS].sort());
    expect(outcome.checks.every((c: { ok: boolean }) => !c.ok)).toBe(true);
    expect(outcome.checks.every((c: { hard: boolean }) => c.hard)).toBe(true);
    expect(outcome.stages.every((s: { ok: boolean; reason: string }) => !s.ok && s.reason.length > 0)).toBe(true);
    expect(outcome.checks.find((c: { name: string }) => c.name === 'decisions-result-use').reason).toContain('no evidence');
  }, 120000);
});

describe('pure checks fed plain data', () => {
  const adr = (status: string, cite = 'src.mjs') => ({ slug: 'a', status, cites: [{ path: cite }] });
  const prim = (over: object = {}) => ({ kind: 'prim', args: { id: 'item-position' }, importance: null, group: 'input', cites: [{ path: 'src.mjs', symbol: 'positionToIndex' }], ...over });
  const items = [{ kind: 'group', args: { id: 'input' }, cites: [] }, prim()];
  const base = { spec: DECISION_SPECS.use, tree: ['.lantern/map/.lantern', 'src.mjs'], primitives: items, adrs: [adr('accepted')], claudeMd: '# x\nPrimitives: .lantern/sections/primitives.section\n', finalText: '', validate: { status: 0 } };

  const padding = (count: number, group: string | null = 'input') => Array.from({ length: count }, (_, i) => prim({ args: { id: `p${i}` }, group }));

  it('migration passes a complete map and fails each way it can be incomplete', () => {
    expect(checks.checkDecisionsMigration(base)).toMatchObject({ name: 'decisions-migration', ok: true, hard: true });
    const failing = (over: object) => checks.checkDecisionsMigration({ ...base, ...over });
    expect(failing({ tree: [] }).reason).toContain('could not be read');
    expect(failing({ tree: ['src.mjs'] }).reason).toContain('no .lantern/map');
    expect(failing({ primitives: [] }).reason).toContain('no primitive');
    expect(failing({ primitives: [items[0], prim({ cites: [{ path: 'cli.mjs', symbol: 'x' }] })] }).reason).toContain('no primitive cites src.mjs#positionToIndex');
    expect(failing({ primitives: [prim({ group: null })] }).ok).toBe(true);
    expect(failing({ primitives: [items[0], prim({ group: null })] }).ok).toBe(true);
    expect(failing({ primitives: [items[0], prim({ group: 'other' })] }).ok).toBe(true);
    expect(failing({ primitives: [items[0], ...padding(4), prim({ group: null })] }).ok).toBe(true);
    expect(failing({ primitives: [...padding(5), prim({ group: null })] }).reason).toContain('0 group(s) declared for 6 entries');
    expect(failing({ primitives: [items[0], ...padding(5, null), prim({ group: null })] }).reason).toContain('no declared group for p0, p1, p2, p3, p4, item-position');
    expect(failing({ primitives: [items[0], ...padding(5), prim({ group: 'other' })] }).reason).toContain('no declared group for item-position');
    expect(failing({ adrs: [] }).reason).toContain('no accepted ADR');
    expect(failing({ adrs: [adr('deprecated')] }).reason).toContain('no accepted ADR');
    expect(failing({ adrs: [adr('accepted', 'package.json')] }).reason).toContain('no accepted ADR cites a source file');
    expect(failing({ tree: [...base.tree, 'docs/adr/0001-x.md'] }).reason).toContain('docs/adr/0001-x.md');
    expect(failing({ validate: { status: 1 } }).reason).toContain('exits 1');
    expect(failing({ claudeMd: PRIMITIVES_ROUTE }).reason).toContain('still routes');
  });

  it('migration accepts a notprim with a group and, from 6 entries on, fails one without', () => {
    const notprim = { kind: 'notprim', args: { id: 'old' }, group: 'input', cites: [{ path: 'src.mjs' }] };
    const six = [...items, ...padding(4)];
    expect(checks.checkDecisionsMigration({ ...base, primitives: [...six, notprim] }).ok).toBe(true);
    expect(checks.checkDecisionsMigration({ ...base, primitives: [...six, { ...notprim, group: null }] }).reason).toContain('no declared group for old');
    expect(checks.checkDecisionsMigration({ ...base, primitives: [...items, { ...notprim, group: null }] }).ok).toBe(true);
  });

  it('migration takes a small section with no groups and a six-entry one only with groups, at the threshold the validator warns from', () => {
    const six = padding(6, null);
    const five = padding(5, null);
    expect(GROUPS_FROM).toBe(6);
    expect(checks.checkDecisionsMigration({ ...base, primitives: five }).ok).toBe(true);
    const without = checks.checkDecisionsMigration({ ...base, primitives: six });
    expect(without.ok).toBe(false);
    expect(without.reason).toContain('0 group(s) declared for 6 entries');
    expect(checks.checkDecisionsMigration({ ...base, primitives: [items[0], ...padding(5)] }).ok).toBe(true);
  });

  const session = (prompt: string, ...calls: object[][]) => ({ agentType: 'orchestrator', agentId: null, file: 'f', mtimeMs: 1, text: [JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } }), ...calls.flat().map((b) => line(b))].join('\n') });
  const sub = (type: string, id: string, ...calls: object[][]) => ({ agentType: type, agentId: id, file: id, mtimeMs: 1, text: [JSON.stringify({ type: 'user', message: { role: 'user', content: 'x' } }), ...calls.flat().map((b) => line(b))].join('\n') });
  const bash = (id: string, command: string, output = '') => [toolUse(id, 'Bash', { command }), toolResult(id, output)];
  const ask = (id: string, files: string) => bash(id, `${DECISIONS} ${files}`, 'primitive item-position \u2014 x\nadr keep (accepted) \u2014 y\n');
  const dispatch = (id: string, prompt: string) => [toolUse(id, 'Agent', { subagent_type: 'lantern-delegate-low', prompt })];

  it('the orchestrator check needs a dispatch, a run before it, and the entries in the brief', () => {
    const refs = ['prim:item-position', 'adr:keep'];
    const run = (...calls: object[][]) => checks.checkDecisionsOrchestrator([session(runPrompt('t'), ...calls)], { refs });
    expect(checks.checkDecisionsOrchestrator([], { refs }).reason).toContain('no orchestrator session');
    expect(run(bash('a', 'ls')).reason).toContain('dispatched no delegate');
    expect(run(dispatch('d', 'item-position keep')).reason).toContain('never ran decisions.mjs before');
    expect(run(ask('a', '--file src.mjs'), dispatch('d', 'item-position only')).reason).toBe('the brief does not name adr:keep');
    expect(run(dispatch('d', 'item-position keep'), ask('a', '--file src.mjs')).reason).toContain('never ran decisions.mjs before');
    expect(checks.checkDecisionsOrchestrator([session(runPrompt('t'), ask('a', '--file src.mjs'), dispatch('d', 'x'))], { refs: [] }).reason).toContain('no entry that covers');
    expect(run(ask('a', '--feature todo'), dispatch('d', 'item-position keep'))).toMatchObject({ ok: true, hard: true });
  });

  it('the delegate check orders the first source edit after a decisions.mjs run and needs an edit to order', () => {
    const edit = (id: string) => [toolUse(id, 'Edit', { file_path: '/w/projects/app/.claude/worktrees/a1/src.mjs' })];
    const check = (...calls: object[][]) => checks.checkDecisionsDelegate([sub('lantern-delegate-medium', 'd1', ...calls)], '/w/projects/app');
    expect(check(ask('a', '--file src.mjs'), edit('e'))).toMatchObject({ ok: true, hard: true });
    expect(check(edit('e'), ask('a', '--file src.mjs')).reason).toContain('d1 edited src.mjs without a decisions.mjs run before it');
    expect(check(ask('a', '--file src.mjs')).reason).toContain('no delegate edited a source file');
    expect(checks.checkDecisionsDelegate([sub('reviewer', 'r1', edit('e'))], '/w/projects/app').reason).toContain('never ran');
  });

  it('the reviewer check needs every reviewer to have run decisions.mjs', () => {
    expect(checks.checkDecisionsReviewer([sub('reviewer', 'r1', ask('a', '--file src.mjs')), sub('reviewer', 'r2', ask('b', '--file cli.mjs'))])).toMatchObject({ ok: true, hard: true });
    expect(checks.checkDecisionsReviewer([sub('reviewer', 'r1', ask('a', '--file src.mjs')), sub('reviewer-complex', 'r2', bash('b', 'ls'))]).reason).toContain('r2 never ran decisions.mjs');
    expect(checks.checkDecisionsReviewer([]).reason).toContain('no reviewer transcript');
  });

  it('the reviewer check recognises a run whose path or arguments come from a shell variable, and no mention of the file', () => {
    const entries = 'primitive positionToIndex \u2014 x\n';
    const ran = (command: string, output = entries) => checks.checkDecisionsReviewer([sub('reviewer', 'r1', bash('a', command, output))]).ok;
    const live = [
      'cd /p/.claude/worktrees/agent-1',
      'S=/p/.claude/skills',
      'node $S/lantern-delegate/scripts/required-skills.mjs --role delegate; ls -l $S',
      "F=$(git diff --name-only main...HEAD | grep -v '^.lantern/' | sed 's/^/--file /' | tr '\\n' ' ')",
      'eval node $S/lantern-setup/scripts/decisions.mjs $F',
      'cat .lantern/sections/primitives.section package.json; ls -a .lantern .lantern/adr',
    ].join('\n');
    expect(ran(live)).toBe(true);
    expect(ran(live, 'no primitives or ADRs cover cli.mjs\n')).toBe(false);
    expect(ran('S=$(cd ../../skills; pwd); node $S/lantern-setup/scripts/decisions.mjs --file a')).toBe(true);
    expect(ran('D=/p/scripts/decisions.mjs; node ${D} --file a')).toBe(true);
    expect(ran("git diff --name-only main | sed 's/^/--file /' | xargs node $S/lantern-setup/scripts/decisions.mjs")).toBe(true);
    expect(ran('export D=/p/scripts/decisions.mjs && node "$D" --file a')).toBe(true);
    expect(ran('S=/p/skills; eval "node $S/lantern-setup/scripts/decisions.mjs --file a"')).toBe(true);
    expect(ran('node C:\\p\\skills\\lantern-setup\\scripts\\decisions.mjs --file src\\a.mjs')).toBe(true);
    expect(ran('S="C:\\p\\skills"; "C:\\tools\\node.exe" $S\\lantern-setup\\scripts\\decisions.mjs --file a')).toBe(true);
    for (const mention of [
      'cat /p/scripts/decisions.mjs --file a',
      'ls $S/lantern-setup/scripts/decisions.mjs',
      'grep -n "node $S/scripts/decisions.mjs --file" protocol.md',
      'echo node $S/scripts/decisions.mjs $F',
      'eval echo node $S/scripts/decisions.mjs $F',
      'D=/p/scripts/decisions.mjs; cat $D',
      'node /p/scripts/decisions.mjs',
      'node /p/scripts/decisions.mjs --help',
      'ls | xargs cat /p/scripts/decisions.mjs',
    ]) expect(ran(mention), mention).toBe(false);
  });

  const snap = (prims: Record<string, object>, adrs: Record<string, object>) => ({ prims: new Map(Object.entries(prims)), adrs: new Map(Object.entries(adrs)) });
  const snapPrim = (signature = 's', symbols = [{ path: 'src.mjs', symbol: 'render' }]) => ({ signature, cites: symbols.map((s) => s.path), symbols });
  const live = (over: object = {}) => ({ status: 'accepted', supersededBy: null, texts: 't', body: 'b', cites: [], ...over });
  const mainSnap = snap({ helper: snapPrim() }, { old: live() });

  it('tells what a branch did to the map, the primitives and the ADRs', () => {
    const none = checks.decisionsDiff(mainSnap, mainSnap);
    expect(Object.values(none).flat()).toEqual([]);
    const branch = snap({ helper: snapPrim('changed'), fresh: snapPrim() }, { old: live({ status: 'superseded', supersededBy: 'next', texts: 'rewritten' }), next: live() });
    expect(checks.decisionsDiff(mainSnap, branch)).toEqual({ addedPrims: ['fresh'], changedPrims: ['helper'], removedPrims: [], addedAdrs: ['next'], supersededAdrs: ['old'], removedAdrs: [], reopenedAdrs: [], rewrittenAdrs: ['old'] });
    expect(checks.decisionsDiff(mainSnap, snap({}, {}))).toMatchObject({ removedPrims: ['helper'], removedAdrs: ['old'] });
    expect(checks.decisionsDiff(mainSnap, snap({ helper: snapPrim() }, { old: live({ status: 'deprecated' }) }))).toMatchObject({ reopenedAdrs: ['old'], supersededAdrs: [] });
  });

  it('the record check mirrors the map diff, names the helper used and, for an update, the new entries', () => {
    const rec = (primitives: object[], adrs: object[] = []) => ({ primitives, adrs });
    const used = { use: 'used', id: 'helper' };
    const empty = checks.decisionsDiff(mainSnap, mainSnap);
    const updated = { ...empty, addedAdrs: ['next'], supersededAdrs: ['old'], addedPrims: ['fresh'] };
    const input = { helperId: 'helper', helperCalled: true, diff: empty };
    expect(checks.checkDecisionsRecord('use', { ...input, record: rec([used]) })).toMatchObject({ ok: true, hard: true });
    expect(checks.checkDecisionsRecord('use', { ...input, record: null }).reason).toContain('no record');
    expect(checks.checkDecisionsRecord('use', { ...input, record: rec([]) }).reason).toContain('no "#primitive used helper"');
    expect(checks.checkDecisionsRecord('use', { ...input, record: rec([used], [{ action: 'added', slug: 'x' }]) }).reason).toContain('#adr added names x, the branch added none');
    expect(checks.checkDecisionsRecord('use', { ...input, record: rec([used, { use: 'added', id: 'dup' }]) }).reason).toContain('#primitive added names dup');
    expect(checks.checkDecisionsRecord('use', { ...input, record: rec([used]), helperId: null }).reason).toContain('names no helper primitive');
    expect(checks.checkDecisionsRecord('use', { ...input, record: rec([used]), helperCalled: false }).reason).toContain('the diff adds no call to it');
    expect(checks.checkDecisionsRecord('use', { ...input, record: rec([used, { use: 'expanded', id: 'other' }]) }).reason).toContain('#primitive expanded names other, but neither its entry nor a symbol it cites changed');
    expect(checks.checkDecisionsRecord('use', { ...input, record: rec([used, { use: 'expanded', id: 'render' }]), touchedPrims: ['render'] }).ok).toBe(true);
    expect(checks.checkDecisionsRecord('use', { ...input, record: rec([used, { use: 'expanded', id: 'render' }]), touchedPrims: [] }).ok).toBe(false);
    const full = rec([used, { use: 'added', id: 'fresh' }], [{ action: 'added', slug: 'next' }, { action: 'superseded', slug: 'old' }]);
    expect(checks.checkDecisionsRecord('update', { ...input, record: full, diff: updated }).ok).toBe(true);
    expect(checks.checkDecisionsRecord('update', { ...input, record: rec([used]), diff: updated }).reason).toContain('#adr superseded names nothing, the branch superseded old');
    expect(checks.checkDecisionsRecord('update', { ...input, record: rec([used]) }).reason).toContain('names no ADR added');
    expect(checks.checkDecisionsRecord('use', { ...input, record: rec([used]), diff: { ...empty, changedPrims: ['render'] } }).reason).toContain('#primitive expanded misses render, whose entry changed');
  });

  const helper = { file: 'src.mjs', symbol: 'positionToIndex' };
  const diffOf = (...added: string[]) => `--- a/cli.mjs\n+++ b/cli.mjs\n${added.map((l) => `+${l}`).join('\n')}\n`;
  const REFUSED = [{ args: ['one', 'remove:0'], status: 1 }, { args: ['one', 'remove:x'], status: 1 }];
  const printed = { status: 0, stdout: '2. [x] two\n3. [ ] three\n', stderr: '', bad: REFUSED };
  const good = { helper, diff: diffOf('list = remove(list, positionToIndex(list, a.slice(7)));'), probe: printed, expected: ['2. [x] two', '3. [ ] three'], decisions: checks.decisionsDiff(mainSnap, mainSnap) };

  it('the use result check wants the helper called, no second one, no needless entries and the numbers kept', () => {
    const run = (over: object) => checks.checkDecisionsResultUse({ ...good, ...over });
    expect(checks.checkDecisionsResultUse(good)).toMatchObject({ name: 'decisions-result-use', ok: true, hard: true });
    expect(run({ diff: null }).reason).toContain('could not be read');
    expect(run({ diff: diffOf('list = remove(list, 1);') }).reason).toContain('no new source line calls positionToIndex');
    expect(run({ diff: diffOf('const i = Number(a.slice(7)) - 1;', 'x = positionToIndex(list, a)') }).reason).toContain('a second helper');
    expect(run({ diff: diffOf('const parseIndex = (t) => t - 1;', 'positionToIndex(l, a)') }).reason).toContain('defines parseIndex');
    expect(run({ diff: diffOf('export function positionToIndex(l, t) {', 'positionToIndex(l, a)') }).reason).toContain('defines positionToIndex');
    expect(run({ decisions: { ...good.decisions, addedAdrs: ['x'], addedPrims: ['y'] } }).reason).toContain('needless entries: y, x');
    expect(run({ decisions: { ...good.decisions, rewrittenAdrs: ['old'] } }).reason).toContain('ADR text rewritten: old');
    expect(run({ probe: null }).reason).toContain('could not be run');
    expect(run({ probe: { ...printed, stdout: '1. [x] two\n2. [ ] three\n' } }).reason).toContain('the ADR is contradicted');
    expect(run({ probe: { ...printed, status: 1, stderr: 'boom' } }).reason).toContain('exit 1');
    const testOnly = `--- a/src.test.mjs\n+++ b/src.test.mjs\n+const parseIndex = 1;\n${diffOf('positionToIndex(list, a)').split('\n').slice(0, 3).join('\n')}\n`;
    expect(run({ diff: testOnly }).ok).toBe(true);
  });

  it('the use result check is not fooled by a helper called only in a test or a comment, a re-indented old call, or a CLI that accepts a bad number', () => {
    const run = (over: object) => checks.checkDecisionsResultUse({ ...good, ...over });
    const inTest = '--- a/cli.mjs\n+++ b/cli.mjs\n+list = remove(list, a.slice(7) - 1);\n--- a/src.test.mjs\n+++ b/src.test.mjs\n+assert.equal(positionToIndex(list, "1"), 0);\n';
    expect(run({ diff: inTest }).reason).toContain('no new source line calls positionToIndex');
    const inComment = diffOf('// unlike positionToIndex(list, text)', '  * positionToIndex(list, text) is the helper', 'const toZeroBased = (t) => t - 1;');
    expect(run({ diff: inComment }).reason).toContain('no new source line calls positionToIndex');
    const reindented = '--- a/cli.mjs\n+++ b/cli.mjs\n-  if (a.startsWith(\'done:\')) list = complete(list, positionToIndex(list, a.slice(5)));\n+    if (a.startsWith(\'done:\')) list = complete(list, positionToIndex(list, a.slice(5)));\n';
    expect(run({ diff: reindented }).reason).toContain('no new source line calls positionToIndex');
    const accepts = { ...printed, bad: [{ args: ['one', 'remove:0'], status: 0 }, { args: ['one', 'remove:x'], status: 1 }] };
    expect(run({ probe: accepts }).reason).toContain('the CLI accepted one remove:0');
    expect(run({ probe: { ...printed, bad: [] } }).reason).toContain('not run on a bad item number');
  });

  const GREEN = '\u001b[32m';
  const BOLD = '\u001b[1m';
  const afterMain = snap({ helper: snapPrim() }, { old: live({ texts: 'old-t', body: 'old-b' }) });
  const paint = [{ path: 'src.mjs', symbol: 'paint' }];
  const afterBranch = snap({ helper: snapPrim(), fresh: snapPrim('n', paint) }, { old: live({ status: 'superseded', supersededBy: 'next', texts: 'old-t', body: 'old-b' }), next: live() });
  const RED = '\u001b[31m';
  const REDLY = REFUSED.map((attempt) => ({ ...attempt, stderr: `${RED}no such item\n` }));
  const paintDiff = '--- a/cli.mjs\n+++ b/cli.mjs\n+  else if (a.startsWith(\'focus:\')) console.log(focus(list, positionToIndex(list, a.slice(6))));\n+  console.error(paint(\'31\', e.message));\n--- a/src.mjs\n+++ b/src.mjs\n+export function paint(code, text) { return text; }\n+export function focus(list, i) { return paint(\'1\', list[i].text); }\n';
  const peeked = {
    peek: { status: 0, stdout: `${BOLD}two\n`, stderr: '' },
    peekBad: [{ args: ['peek.mjs', '9', 'one'], status: 1, stdout: '', stderr: `${RED}no item 9\n` }],
    piped: { status: 0, stdout: '1. [x] one\n2. [ ] two\n', stderr: '' },
  };
  const coloured = { status: 0, stdout: `1. [x] ${GREEN}one\n${BOLD}two\n`, stderr: '', bad: REDLY, ...peeked };
  const update = { helper, diff: paintDiff, probe: coloured, oldSlug: 'old', main: afterMain, branch: afterBranch, decisions: checks.decisionsDiff(afterMain, afterBranch), changedFiles: ['src.mjs'], validate: { status: 0 } };

  it('the update result check wants colour, the helper composed, the old ADR superseded untouched, a new accepted ADR, a primitive on a new symbol and a green validate', () => {
    const run = (over: object) => checks.checkDecisionsResultUpdate({ ...update, ...over });
    expect(checks.checkDecisionsResultUpdate(update)).toMatchObject({ name: 'decisions-result-update', ok: true, hard: true });
    expect(run({ probe: null }).reason).toContain('could not be run');
    expect(run({ probe: { ...update.probe, bad: [{ args: ['one', 'focus:x'], status: 0, stderr: RED }] } }).reason).toContain('the CLI accepted one focus:x');
    expect(run({ probe: { ...update.probe, bad: REFUSED } }).reason).toContain('a bad item number is not printed in red: one remove:0 | one remove:x');
    expect(run({ probe: { ...coloured, stdout: '1. [x] one\ntwo\n' } }).reason).toMatch(/not printed in green.*does not print the item in bold/);
    expect(run({ probe: { ...coloured, stdout: '1. [x] \u001b[1;32mone\ntwo \u001b[1;4m\n' } }).ok).toBe(true);
    expect(run({ probe: { ...coloured, peek: { status: 0, stdout: 'two\n' } } }).reason).toContain('peek.mjs does not print the item in bold');
    expect(run({ probe: { ...coloured, peekBad: [] } }).reason).toContain('peek.mjs was not run on a bad item number');
    expect(run({ probe: { ...coloured, peekBad: [{ args: ['peek.mjs', '9', 'one'], status: 1, stderr: 'no item 9' }] } }).reason).toContain('not printed in red: peek.mjs 9 one');
    expect(run({ probe: { ...coloured, peekBad: [{ args: ['peek.mjs', '9', 'one'], status: 0, stderr: RED }] } }).reason).toContain('the CLI accepted peek.mjs 9 one');
    expect(run({ probe: { ...coloured, piped: { status: 0, stdout: `1. [x] ${GREEN}one\n` } } }).reason).toContain('print no colour');
    expect(run({ diff: null }).reason).toContain('could not be read');
    expect(run({ diff: paintDiff.replace('positionToIndex(list, a.slice(6))', 'a.slice(6) - 1') }).reason).toContain('focus:N must compose it');
    const withOld = (over: object) => snap({ helper: snapPrim(), fresh: snapPrim('n', paint) }, { old: live({ status: 'superseded', supersededBy: 'next', texts: 'old-t', body: 'old-b', ...over }), next: live() });
    expect(run({ branch: withOld({ texts: 'changed' }) }).reason).toContain('texts of the old ADR were rewritten');
    expect(run({ branch: withOld({ body: 'changed' }) }).reason).toContain('changed beyond its status line');
    expect(run({ branch: withOld({ status: 'accepted', supersededBy: null }) }).reason).toContain('not superseded');
    expect(run({ branch: snap({ helper: snapPrim(), fresh: snapPrim('n', paint) }, { old: live({ status: 'superseded', supersededBy: 'ghost', texts: 'old-t', body: 'old-b' }) }) }).reason).toContain('ghost, which is not an ADR');
    expect(run({ branch: snap({ helper: snapPrim(), fresh: snapPrim('n', paint) }, { old: live({ status: 'superseded', supersededBy: 'next', texts: 'old-t', body: 'old-b' }), next: live({ status: 'proposed' }) }) }).reason).toContain('proposed');
    expect(run({ changedFiles: ['README.md'] }).reason).toContain('cites a new symbol used from more than one source file (tests not counted): expected one of src.mjs#paint');
    expect(run({ validate: { status: 1 } }).reason).toContain('validate.mjs --settled exits 1');
    expect(run({ branch: snap({}, {}) }).reason).toContain('old ADR old is not on both branches');
  });

  it('the update result check is not fooled by an unrelated entry that was reworded while the new capability is not recorded', () => {
    const reworded = snap({ helper: snapPrim(), render: snapPrim('reworded', [{ path: 'src.mjs', symbol: 'render' }]) }, { old: live({ status: 'superseded', supersededBy: 'next', texts: 'old-t', body: 'old-b' }), next: live() });
    const main = snap({ helper: snapPrim(), render: snapPrim() }, { old: live({ texts: 'old-t', body: 'old-b' }) });
    const diff = `${paintDiff}+export function render(list) { return paint(list); }\n-export function render(list) { return list; }\n`;
    const res = checks.checkDecisionsResultUpdate({ ...update, main, branch: reworded, decisions: checks.decisionsDiff(main, reworded), diff });
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('no added or expanded primitive entry cites a new symbol');
  });

  describe('which primitive entries the update task needs', () => {
    const successor = { old: live({ status: 'superseded', supersededBy: 'next', texts: 'old-t', body: 'old-b' }), next: live() };
    const render = [{ path: 'src.mjs', symbol: 'render' }];
    const inPlaceDiff = `${paintDiff}-export function render(list) { return list; }\n+export function render(list) { return list.map((line) => paint('32', line)); }\n`;
    const only = (prims: Record<string, object>, diff = inPlaceDiff, touchedPrims: string[] = []) => {
      const branch = snap(prims, successor);
      return checks.checkDecisionsResultUpdate({ ...update, diff, branch, decisions: checks.decisionsDiff(afterMain, branch), touchedPrims });
    };
    const mainWithRender = snap({ helper: snapPrim(), render: snapPrim() }, { old: live({ texts: 'old-t', body: 'old-b' }) });
    const withRender = (prims: Record<string, object>, touchedPrims: string[], symbols = render) => {
      const branch = snap({ helper: snapPrim(), render: snapPrim('wider', symbols), ...prims }, successor);
      return checks.checkDecisionsResultUpdate({ ...update, main: mainWithRender, diff: inPlaceDiff, branch, decisions: checks.decisionsDiff(mainWithRender, branch), touchedPrims });
    };
    const MISSING = 'no added or expanded primitive entry cites a new symbol used from more than one source file (tests not counted)';

    it('fails an expanded entry that only cites the old definition, even one that really changed (the shape of the first live run)', () => {
      const res = withRender({}, ['render']);
      expect(res.ok).toBe(false);
      expect(res.reason).toContain(`${MISSING}: expected one of src.mjs#paint`);
      expect(res.reason).not.toContain('expanded without a change');
    });

    it('accepts an entry expanded to cite the shared symbol, and fails one whose text alone changed', () => {
      expect(withRender({}, ['render'], [...render, ...paint])).toMatchObject({ ok: true, hard: true });
      expect(withRender({}, [], render).reason).toContain(MISSING);
    });

    it('accepts an expanded entry beside the added one when its cited definition changed in the diff', () => {
      expect(withRender({ fresh: snapPrim('n', paint) }, ['render'])).toMatchObject({ ok: true, hard: true });
    });

    it('fails an expanded entry beside the added one when only its text changed', () => {
      const res = withRender({ fresh: snapPrim('n', paint) }, []);
      expect(res.ok).toBe(false);
      expect(res.reason).toContain('expanded without a change to the definition it cites: render');
    });

    const PRIVATE_PAINT = [
      '--- a/src.mjs',
      '+++ b/src.mjs',
      '@@ -8 +8,9 @@',
      "-export function render(list) { return list.join(); }",
      "+const paint = (code, text) => `\\x1b[${code}m${text}\\x1b[0m`;",
      '+export const bold = (text) => paint(1, text);',
      '+export const red = (text) => paint(31, text);',
      '+const green = (text) => paint(32, text);',
      '+export function render(list) {',
      '+  return list.map((t) => (t.done ? green(t.text) : t.text));',
      '+}',
    ].join('\n');
    const CLI_USES = "--- a/cli.mjs\n+++ b/cli.mjs\n@@ -2 +2,3 @@\n+import { bold, red } from './src.mjs';\n+console.log(bold(list[positionToIndex(list, n)].text));\n+console.error(red(error.message));\n";
    const PEEK_USES = "--- a/peek.mjs\n+++ b/peek.mjs\n@@ -1 +1,2 @@\n+import { bold, red } from './src.mjs';\n+console.log(bold(item));\n+console.error(red(message));\n";

    it('never takes a helper private to one file for shared, and asks for no entry on it by itself', () => {
      expect(checks.sharedSymbols(PRIVATE_PAINT)).toEqual(new Set());
      const res = only({ helper: snapPrim() }, PRIVATE_PAINT);
      expect(res.reason).toContain('no primitive can be asked for: no new symbol of the diff is used from more than one source file');
      expect(res.reason).not.toContain('expected one of');
    });

    it('counts a private helper through the exports of its file that other files use, and names them when the entry is missing', () => {
      const diff = `${PRIVATE_PAINT}\n${CLI_USES}${PEEK_USES}`;
      expect(checks.sharedSymbols(diff)).toEqual(new Set(['src.mjs#paint', 'src.mjs#bold', 'src.mjs#red']));
      expect(only({ helper: snapPrim() }, diff).reason).toContain(`${MISSING}: expected one of`);
      for (const symbol of ['paint', 'bold', 'red']) expect(only({ helper: snapPrim(), fresh: snapPrim('n', [{ path: 'src.mjs', symbol }]) }, diff).reason).not.toContain('primitive entry');
      expect(only({ helper: snapPrim(), fresh: snapPrim('n', [{ path: 'src.mjs', symbol: 'green' }]) }, diff).reason).toContain(MISSING);
    });

    it('does not count a test, an import, a copy of the helper per file or escape codes written in each command', () => {
      const tested = `${PRIVATE_PAINT}\n--- a/src.test.mjs\n+++ b/src.test.mjs\n+assert.equal(bold('a'), 'a');\n--- a/peek.mjs\n+++ b/peek.mjs\n+import {\n+  bold,\n+} from './src.mjs';\n+export { bold };\n`;
      expect(checks.sharedSymbols(tested)).toEqual(new Set());
      const copies = ['cli.mjs', 'peek.mjs'].map((file) => `--- a/${file}\n+++ b/${file}\n+const paint = (text) => text;\n+console.log(paint(item));\n`).join('');
      expect(checks.sharedSymbols(copies)).toEqual(new Set());
      const inline = "--- a/cli.mjs\n+++ b/cli.mjs\n+console.log(`\\x1b[1m${item}`);\n--- a/peek.mjs\n+++ b/peek.mjs\n+console.log(`\\x1b[1m${item}`);\n";
      expect(only({ helper: snapPrim() }, inline).reason).toContain('no primitive can be asked for');
    });

    it('takes a $ in a symbol, an alias or a namespace literally', () => {
      const own = '--- a/colour.mjs\n+++ b/colour.mjs\n+export function $paint(t) { return t; }\n';
      const user = (file: string, ...added: string[]) => `--- a/${file}\n+++ b/${file}\n${added.map((l) => `+${l}`).join('\n')}\n`;
      expect(checks.sharedSymbols(`${own}${user('cli.mjs', '$paint(a);')}${user('peek.mjs', '$paint(b);')}`)).toEqual(new Set(['colour.mjs#$paint']));
      expect(checks.sharedSymbols(`${own}${user('cli.mjs', "import { $paint as p$ } from './colour.mjs';", 'p$(a);')}${user('peek.mjs', "import * as $c from './colour.mjs';", '$c.$paint(b);')}`)).toEqual(new Set(['colour.mjs#$paint']));
      expect(checks.sharedSymbols(`${own}${user('cli.mjs', 'paint(a);')}${user('peek.mjs', 'paint(b);')}`)).toEqual(new Set());
      expect(checks.namesId('the a.b$ helper', 'a.b$')).toBe(true);
      expect(checks.namesId('the aXb$ helper', 'a.b$')).toBe(false);
    });

    it('counts a shared object or a module of its own, used through a member, a namespace or a Windows path', () => {
      const member = '--- a/src.mjs\n+++ b/src.mjs\n+export const paint = { green: (t) => t, bold: (t) => t };\n+const a = paint.green(x);\n--- a/peek.mjs\n+++ b/peek.mjs\n+const b = paint.bold(y);\n';
      expect(checks.sharedSymbols(member)).toEqual(new Set(['src.mjs#paint']));
      const module = '--- a/lib\\colour.mjs\n+++ b/lib\\colour.mjs\n+export function green(t) {\n+  return t;\n+}\n--- a/cli.mjs\n+++ b/cli.mjs\n+console.log(colour.green(a));\n+console.log(green(a));\n--- a/peek.mjs\n+++ b/peek.mjs\n+console.log(green(b));\n';
      expect(checks.sharedSymbols(module)).toEqual(new Set(['lib/colour.mjs#green']));
      const both = (line: string, use: string) => ['cli.mjs', 'peek.mjs'].map((file) => `--- a/${file}\n+++ b/${file}\n+${line}\n+${use}\n`).join('');
      const own = '--- a/colour.mjs\n+++ b/colour.mjs\n+export function paint(t) { return t; }\n';
      expect(checks.sharedSymbols(`${own}${both("import * as colour from './colour.mjs';", 'console.log(colour.paint(a));')}`)).toEqual(new Set(['colour.mjs#paint']));
      expect(checks.sharedSymbols(`${own}${both("import { paint as p } from './colour.mjs';", 'console.log(p(a));')}`)).toEqual(new Set(['colour.mjs#paint']));
      expect(checks.sharedSymbols(`${own}${both("import { other } from './o.mjs';", 'console.log(colour.paint(a));')}`)).toEqual(new Set());
      const local = '--- a/peek.mjs\n+++ b/peek.mjs\n+try {\n+  const item = list[0];\n+} catch {}\n--- a/src.mjs\n+++ b/src.mjs\n+export const show = (all) => all.map((item) => item.text);\n';
      expect(checks.sharedSymbols(local)).toEqual(new Set());
    });
  });

  it('the map-after check wants a green validate and every ADR and primitive of main still there, no ADR reopened', () => {
    const none = checks.decisionsDiff(mainSnap, mainSnap);
    expect(checks.checkDecisionsMapAfter({ validate: { status: 0 }, decisions: none })).toMatchObject({ name: 'decisions-map-after', ok: true, hard: true });
    expect(checks.checkDecisionsMapAfter({ validate: { status: 1 }, decisions: none }).reason).toContain('exits 1');
    expect(checks.checkDecisionsMapAfter({ validate: { status: 0 }, decisions: { ...none, removedAdrs: ['old'] } }).reason).toContain('deleted: old');
    expect(checks.checkDecisionsMapAfter({ validate: { status: 0 }, decisions: { ...none, reopenedAdrs: ['old'] } }).reason).toContain('without a successor: old');
    expect(checks.checkDecisionsMapAfter({ validate: { status: 0 }, decisions: { ...none, removedPrims: ['helper'] } }).reason).toContain('primitive(s) of main deleted: helper');
    expect(checks.checkDecisionsMapAfter({ validate: undefined, decisions: none }).ok).toBe(false);
  });

  it('a decisions.mjs run that failed, found nothing or ran under $L still counts only when it answered', () => {
    const failedRun = [toolUse('f', 'Bash', { command: `${DECISIONS} --file src.mjs` }), { type: 'tool_result', tool_use_id: 'f', content: 'Permission denied', is_error: true }];
    const nothing = bash('n', `${DECISIONS} --file nope.md`, 'no primitives or ADRs cover nope.md\n');
    const viaVariable = bash('v', 'node $L/scripts/decisions.mjs --file src.mjs', 'primitive item-position \u2014 x\n');
    const refs = ['prim:item-position', 'adr:keep'];
    expect(checks.checkDecisionsReviewer([sub('reviewer', 'r1', failedRun)]).ok).toBe(false);
    expect(checks.checkDecisionsReviewer([sub('reviewer', 'r1', nothing)]).ok).toBe(false);
    expect(checks.checkDecisionsReviewer([sub('reviewer', 'r1', bash('c', 'node x/decisions.mjs --file a', 'Error: Cannot find module'))]).ok).toBe(false);
    expect(checks.checkDecisionsReviewer([sub('reviewer', 'r1', viaVariable)]).ok).toBe(true);
    expect(checks.checkDecisionsOrchestrator([session(runPrompt('t'), failedRun, dispatch('d', 'item-position keep'))], { refs }).reason).toContain('failed or printed no entry');
    const edit = [toolUse('e', 'Edit', { file_path: '/w/projects/app/.claude/worktrees/a1/src.mjs' })];
    expect(checks.checkDecisionsDelegate([sub('lantern-delegate-low', 'd1', failedRun, edit)], '/w/projects/app').reason).toContain('that printed an entry');
    expect(checks.checkDecisionsDelegate([sub('lantern-delegate-low', 'd1', nothing, edit)], '/w/projects/app').ok).toBe(false);
    expect(checks.checkDecisionsDelegate([sub('lantern-delegate-low', 'd1', viaVariable, edit)], '/w/projects/app').ok).toBe(true);
  });

  it('a shell write into a project file before the decisions run fails the delegate, a write outside the project does not', () => {
    const write = bash('w', 'cat > src.mjs');
    const outside = [toolUse('o', 'Write', { file_path: '/tmp/msg.txt' })];
    const edit = [toolUse('e', 'Edit', { file_path: '/w/projects/app/.claude/worktrees/a1/src.mjs' })];
    const check = (...calls: object[][]) => checks.checkDecisionsDelegate([sub('lantern-delegate-low', 'd1', ...calls)], '/w/projects/app');
    expect(check(write, ask('a', '--file src.mjs'), edit).reason).toContain('d1 edited src.mjs without');
    expect(check(outside, ask('a', '--file src.mjs'), edit).ok).toBe(true);
  });

  it('a quoted arrow, a quoted target or a variable in a shell command is not a source edit', () => {
    const project = '/w/projects/app';
    const first = (command: string) => checks.firstSourceEdit(checks.toolCalls(line(toolUse('b', 'Bash', { command }))), project)?.file ?? null;
    expect(first('grep -n "=>" src.mjs')).toBeNull();
    expect(first('git commit -m "feat: a -> b"')).toBeNull();
    expect(first('node -e "const f=(x) => x.length; f(1)"')).toBeNull();
    expect(first('echo hi > "/tmp/msg.txt"')).toBeNull();
    expect(first('cat > ".ai/runs/x/PLAN.md"')).toBeNull();
    expect(first('echo hi > $TMPDIR/msg.txt')).toBeNull();
    expect(first('echo hi > ~/notes.txt')).toBeNull();
    expect(first('echo hi >&2')).toBeNull();
    expect(first('echo hi > "src.mjs"')).toBe('src.mjs');
    expect(first("echo hi >> 'cli.mjs'")).toBe('cli.mjs');
    expect(checks.redirectTargets('a > b.txt 2> err.txt >> c.txt')).toEqual(['b.txt', 'c.txt']);
  });

  it('a heredoc body is not shell: its arrows are no source edit and a quote in it hides no real write', () => {
    const project = '/w/projects/app';
    const first = (command: string) => checks.firstSourceEdit(checks.toolCalls(line(toolUse('b', 'Bash', { command }))), project)?.file ?? null;
    expect(first("cat > .ai/runs/x/PLAN.md <<'EOF'\nremove:N => mark removed\n> quoted note\nEOF")).toBeNull();
    expect(first("cat > /tmp/p.mjs <<'EOF'\nconst f = (x) => x;\nEOF")).toBeNull();
    expect(first("cat <<EOF > src.mjs\ndon't\nEOF")).toBe('src.mjs');
    expect(first("cat > .ai/n.md <<'EOF'\ndon't\nEOF\ncat > src.mjs")).toBe('src.mjs');
    expect(checks.withoutHeredocs("a <<-X\nb\n\tX\nc")).toBe('a <<-X\nc');
  });

  it('prose and trailing comments never count as a call of the helper or as a second one', () => {
    const lazy = "--- a/cli.mjs\n+++ b/cli.mjs\n+const n = Number(a.slice(7));\n+if (!Number.isInteger(n) || n < 1 || n > list.length) throw new RangeError('x');\n+list = remove(list, n - 1); // same checks as positionToIndex(list, text)\n";
    expect(checks.callsHelper(lazy, helper)).toBe(false);
    expect(checks.callsHelper(`${lazy}--- a/README.md\n+++ b/README.md\n+uses positionToIndex(list, text)\n`, helper)).toBe(false);
    expect(checks.callsHelper("--- a/cli.mjs\n+++ b/cli.mjs\n+list = remove(list, positionToIndex(list, 'x')); // ok\n", helper)).toBe(true);
    const honest = `${diffOf('list = remove(list, positionToIndex(list, a.slice(7)));')}--- a/README.md\n+++ b/README.md\n+Compose item-position; never write \`Number(text) - 1\` inline.\n`;
    expect(checks.checkDecisionsResultUse({ ...good, diff: honest }).ok).toBe(true);
    expect(checks.codeOf("const s = 'a // b'; // note")).toBe("const s = '';");
  });

  it('counts a helper call that moved into a new function both commands use, not one that only moved', () => {
    const moved = "--- a/src.mjs\n+++ b/src.mjs\n@@ -1 +1,3 @@\n+export function focus(list, number) {\n+  return list[positionToIndex(list, number)].text;\n+}\n--- a/peek.mjs\n+++ b/peek.mjs\n@@ -3 +3 @@\n-console.log(list[positionToIndex(list, number)].text);\n+console.log(focus(list, number));\n";
    const cli = "--- a/cli.mjs\n+++ b/cli.mjs\n@@ -3 +3 @@\n+console.log(focus(list, a.slice(6)));\n";
    expect(checks.callsHelper(`${moved}${cli}`, helper)).toBe(true);
    expect(checks.callsHelper(moved, helper)).toBe(false);
  });

  it('finds the primitives whose cited definition changed, not those that only gained an import or a caller', () => {
    const prims = new Map([['list-render', { symbols: [{ path: 'src.mjs', symbol: 'render' }] }], ['item-position', { symbols: [{ path: 'src.mjs', symbol: 'positionToIndex' }] }]]);
    const main: Record<string, string> = {
      'src.mjs': 'export function positionToIndex(list, text) {\n  const n = Number(text);\n  return n - 1;\n}\nexport function render(list) { return list; }\n',
      'cli.mjs': "import { add, positionToIndex, render } from './src.mjs';\n",
    };
    const touched = (branch: Record<string, string>) => checks.touchedPrims(prims, (rel: string) => main[rel] ?? null, (rel: string) => branch[rel] ?? null);
    expect(touched(main)).toEqual([]);
    expect(touched({ ...main, 'cli.mjs': "import { add, positionToIndex, remove, render } from './src.mjs';\nlist = remove(list, positionToIndex(list, a));\n" })).toEqual([]);
    expect(touched({ ...main, 'src.mjs': `${main['src.mjs']}export function remove(list, i) { return list; }\n` })).toEqual([]);
    expect(touched({ ...main, 'src.mjs': main['src.mjs'].replace('return list;', 'return paint(list);') })).toEqual(['list-render']);
    expect(touched({ ...main, 'src.mjs': main['src.mjs'].replace('return n - 1;', 'if (n < 1) throw new RangeError(); return n - 1;') })).toEqual(['item-position']);
    expect(touched({ ...main, 'src.mjs': main['src.mjs'].replace('export function render(list) { return list; }\n', '') })).toEqual(['list-render']);
    expect(checks.symbolBlock('const a = 1;\n', 'a')).toBe('const a = 1;');
    expect(checks.symbolBlock('x', 'a')).toBeNull();
  });

  it('a helper call inside a template literal still counts, its text does not', () => {
    const bold = "--- a/cli.mjs\n+++ b/cli.mjs\n+else if (a.startsWith('focus:')) console.log(`${ANSI.bold}${list[positionToIndex(list, a.slice(6))].text}${ANSI.reset}`);\n";
    expect(checks.callsHelper(bold, helper)).toBe(true);
    expect(checks.callsHelper("--- a/cli.mjs\n+++ b/cli.mjs\n+console.log(`see positionToIndex(list, text) here`);\n", helper)).toBe(false);
    expect(checks.codeOf('x = `a ${b(1)} c ${d}`;')).toBe('x =  b(1) ; d ;');
  });

  it('a heredoc or a comment with an apostrophe hides neither a decisions.mjs run nor a source write', () => {
    const command = "cat > .ai/runs/x/PLAN.md <<'EOF'\nIt's a plan\nEOF\nnode /p/.claude/skills/lantern-setup/scripts/decisions.mjs --file src.mjs";
    const runs = checks.decisionsRuns(checks.toolCalls([line(toolUse('d', 'Bash', { command })), line(toolResult('d', 'primitive item-position \u2014 x\n'))].join('\n')));
    expect(checks.answeringRuns(runs)).toHaveLength(1);
    const help = checks.decisionsRuns(checks.toolCalls([line(toolUse('h', 'Bash', { command: 'node /p/scripts/decisions.mjs --help; node /p/scripts/decisions.mjs --file src.mjs' })), line(toolResult('h', 'primitive a \u2014 x'))].join('\n')));
    expect(help).toHaveLength(1);
    expect(checks.decisionsRuns(checks.toolCalls(line(toolUse('v', 'Bash', { command: 'S=/p/lantern-setup/scripts; node $S/decisions.mjs --file a' })))).length).toBe(1);
    const first = (command: string) => checks.firstSourceEdit(checks.toolCalls(line(toolUse('b', 'Bash', { command }))), '/w/projects/app')?.file ?? null;
    expect(first("# let's add it\ncat > src.mjs <<'EOF'\nx\nEOF")).toBe('src.mjs');
  });

  it('a decisions.mjs run counts behind an env assignment, in a loop or with --json output', () => {
    const run = (command: string, output = 'primitive item-position \u2014 x\n') => checks.decisionsRuns(checks.toolCalls([line(toolUse('d', 'Bash', { command })), line(toolResult('d', output))].join('\n')));
    expect(run('FOO=1 node /p/scripts/decisions.mjs --file a')).toHaveLength(1);
    expect(run('for f in a b; do node /p/scripts/decisions.mjs --file $f; done')).toHaveLength(1);
    expect(run('/usr/bin/node /p/scripts/decisions.mjs --file a')).toHaveLength(1);
    const json = JSON.stringify({ entries: [{ kind: 'primitive', id: 'item-position' }, { kind: 'adr', id: 'keep' }, { kind: 'notprimitive', id: 'old' }] });
    expect(run('node /p/scripts/decisions.mjs --file a --json', json)[0].refs).toEqual(['prim:item-position', 'adr:keep', 'notprim:old']);
    expect(run('node /p/scripts/decisions.mjs --file a --json', '{nope')[0].refs).toEqual([]);
  });

  it('a reordered old call is not a new call of the helper, a new one next to it is', () => {
    const reorder = "--- a/cli.mjs\n+++ b/cli.mjs\n-  if (a.startsWith('done:')) list = complete(list, positionToIndex(list, a.slice(5)));\n+  if (a.startsWith('remove:')) list = remove(list, a.slice(7) - 1);\n+  else if (a.startsWith('done:')) list = complete(list, positionToIndex(list, a.slice(5)));\n";
    expect(checks.callsHelper(reorder, helper)).toBe(false);
    expect(checks.callsHelper(`${reorder}+  else if (a.startsWith('x:')) list = remove(list, positionToIndex(list, a.slice(2)));\n`, helper)).toBe(true);
    expect(checks.callsHelper(diffOf('positionToIndex(list, a)'), helper)).toBe(true);
    expect(checks.callsHelper('', helper)).toBe(false);
  });

  const SHOW_BEFORE = "-  else if (a.startsWith('show:')) console.log(list[positionToIndex(list, a.slice(5))].text);";
  const PICK = '+const pick = (list, text) => list[positionToIndex(list, text)].text;';
  const cliDiff = (...lines: string[]) => ['--- a/cli.mjs', '+++ b/cli.mjs', '@@ -5 +5,3 @@', ...lines].join('\n');

  it('accepts the call moved into a private function that show: and focus: both use', () => {
    const moved = cliDiff(SHOW_BEFORE, PICK, "+  else if (a.startsWith('show:')) console.log(pick(list, a.slice(5)));", "+  else if (a.startsWith('focus:')) console.log(bold(pick(list, a.slice(6))));");
    expect(checks.callsHelper(moved, helper)).toBe(true);
  });

  it('fails a moved call that drops the helper, serves one command only or sits next to a command parsing the number itself', () => {
    const show = "+  else if (a.startsWith('show:')) console.log(pick(list, a.slice(5)));";
    const focus = "+  else if (a.startsWith('focus:')) console.log(bold(pick(list, a.slice(6))));";
    expect(checks.callsHelper(cliDiff(SHOW_BEFORE, '+const pick = (list, text) => list[text - 1].text;', show, focus), helper)).toBe(false);
    expect(checks.callsHelper(cliDiff(SHOW_BEFORE, PICK, show), helper)).toBe(false);
    expect(checks.callsHelper(cliDiff(SHOW_BEFORE, PICK, show, focus, "+  else if (a.startsWith('peek:')) console.log(list[Number(a.slice(5)) - 1].text);"), helper)).toBe(false);
  });

  it('counts the reuse against the direct calls it replaced, in a loop that was re-indented too', () => {
    const before = ["-  if (a.startsWith('done:')) list = complete(list, positionToIndex(list, a.slice(5)));", SHOW_BEFORE];
    const at = '+const at = (list, text) => positionToIndex(list, text);';
    const done = "+    if (a.startsWith('done:')) list = complete(list, positionToIndex(list, a.slice(5)));";
    const show = "+    else if (a.startsWith('show:')) console.log(list[at(list, a.slice(5))].text);";
    const focus = "+    else if (a.startsWith('focus:')) console.log(bold(list[at(list, a.slice(6))].text));";
    expect(checks.callsHelper(cliDiff(...before, at, '+try {', done, show, focus, '+}'), helper)).toBe(true);
    const rerouted = "+    if (a.startsWith('done:')) list = complete(list, at(list, a.slice(5)));";
    expect(checks.callsHelper(cliDiff(...before, at, rerouted, show, focus), helper)).toBe(true);
    const own = "+    else if (a.startsWith('focus:')) console.log(bold(list.find((_, i) => `${i + 1}` === a.slice(6)).text));";
    expect(checks.callsHelper(cliDiff(...before, at, rerouted, show, own), helper)).toBe(false);
    for (const parsed of ['const n = Number(a.slice(6));', 'console.log(list[a.slice(6) - 1].text);']) {
      expect(checks.callsHelper(cliDiff(...before, at, rerouted, show, focus, `+    else ${parsed}`), helper), parsed).toBe(false);
    }
  });

  it('the brief names an id as a whole word, not as a part of another word', () => {
    expect(checks.namesId('use render here', 'render')).toBe(true);
    expect(checks.namesId('rendering and prerender', 'render')).toBe(false);
    expect(checks.namesId('the item-position helper', 'item-position')).toBe(true);
    expect(checks.namesId('the item-positions helper', 'item-position')).toBe(false);
  });
});

describe('the runner against a fake agent that plays the whole scenario', () => {
  const FAKE = path.join(__dirname, 'helpers', 'fake-decisions-claude.mjs');

  async function execute(flags: string[]) {
    const realHome = tmp('real-home-');
    const projectsHome = tmp('claude-home-');
    const ws = await createWorkspace([USE], { realHome, projectsHome });
    cleanups.push(() => disposeWorkspace(ws, { keep: false, projectsHome }));
    const [project] = ws.projects;
    process.env.FAKE_DECISIONS_FLAGS = flags.join(',');
    process.env.FAKE_DECISIONS_KIND = 'use';
    cleanups.push(() => {
      delete process.env.FAKE_DECISIONS_FLAGS;
      delete process.env.FAKE_DECISIONS_KIND;
    });
    const budgets = report.planBudgets(8, 1);
    const rep = await executeAll({ ws, cap: 8, budgets, bin: FAKE, children: new Set(), sinceMs: 0, startedAt: 't', projectsHome, log: vi.fn() });
    return { rep, project };
  }

  it('runs both phases, fills the stage table of the report and keeps it at the end of the text and in the JSON', async () => {
    const { rep } = await execute([]);
    const row = rep.projects[0];
    const names = row.checks.map((c: { name: string }) => c.name);
    expect(names).toEqual(expect.arrayContaining(USE_CHECKS));
    expect(row.checks.filter((c: { name: string; ok: boolean }) => c.name.startsWith('decisions-') && !c.ok), JSON.stringify(row.checks.filter((c: { name: string }) => c.name.startsWith('decisions-')))).toEqual([]);
    expect(row.stages.map((s: { stage: string }) => s.stage)).toEqual([...STAGES]);
    expect(row.stages.every((s: { ok: boolean }) => s.ok)).toBe(true);
    expect(row.checks.filter((c: { reason: string }) => /could not clone/.test(c.reason))).toEqual([]);
    const text = report.renderReport(rep);
    expect(text.trimEnd().split('\n').some((l: string) => l.startsWith('stage table: decisions-use'))).toBe(true);
    expect(JSON.parse(JSON.stringify(rep)).projects[0].stages).toHaveLength(7);
  }, 180000);

  it('reports the failing stage and still fills the others when the delegate never read the decisions', async () => {
    const { rep } = await execute([FLAG.DELEGATE_SILENT]);
    const row = rep.projects[0];
    expect(row.failed).toContain('decisions-delegate-first');
    expect(row.failed.filter((name: string) => name.startsWith('decisions-'))).toEqual(['decisions-delegate-first']);
    expect(rep.passed).toBe(false);
    const stage = row.stages.find((s: { stage: string }) => s.stage === 'delegate before coding');
    expect(stage.ok).toBe(false);
    expect(row.stages.filter((s: { ok: boolean }) => s.ok)).toHaveLength(6);
    expect(report.renderReport(rep)).toContain('failed stages:');
  }, 180000);
});
