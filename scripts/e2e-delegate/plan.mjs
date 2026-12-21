import { CHECK_DOCS, DECISION_CHECK_DOCS, RECORD_CHECK_DOCS } from './checks.mjs';
import { DECISION_PROJECTS, extrasOf, offOf, orchestratorExtrasOf, PROJECTS, RECORD_MODE_PROJECTS } from './projects.mjs';
import { DECISIONS_CAP_USD, decisionsEstimate, ESTIMATE_USD, MAP_BUILD_RATE_USD, ORCHESTRATOR_RUN_RATE_USD, planBudgets, RECORD_MODES_CAP_USD, RECORD_MODES_ESTIMATE_USD, resolveCap } from './report.mjs';
import { STAGES } from './stages.mjs';

export const USAGE = `usage: pnpm run e2e:delegate -- --yes [--dry-run] [--keep] [--only name,name] [--record-modes | --decisions]
  Reruns the lantern-delegate end-to-end test on four fresh dummy projects with a mock Bitbucket,
  a fake ssh and headless Claude sessions. It spends real money, so it refuses to start without
  --yes (or E2E_YES=1). --dry-run prints the plan and exits without spawning claude.
  E2E_MAX_USD sets the cost cap in USD (default 12, 9 with --record-modes, 8 with --decisions), CLAUDE_BIN the claude
  binary, --keep keeps the temp projects and the session transcripts, --only runs a subset of the projects.
  --record-modes runs three fresh projects instead, one per record mode (flow, ledger, both), each pinned
  to its mode with LANTERN_RECORD_MODE in its own settings, and checks every delegate followed its mode's rules.
  --decisions runs two fresh projects instead (decisions-use, decisions-update) that start with an old-style
  docs/primitives.md and docs/adr/, and proves with real sessions at which stage primitives and ADRs are read,
  used and updated: the report ends with a stage table per project. The prompts and tasks never name them.`;

export function parseArgs(argv, env) {
  const opts = { yes: env.E2E_YES === '1', dryRun: false, keep: false, only: null, help: false, recordModes: false, decisions: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') continue;
    if (arg === '--yes') opts.yes = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--keep') opts.keep = true;
    else if (arg === '--record-modes') opts.recordModes = true;
    else if (arg === '--decisions') opts.decisions = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--only') opts.only = (argv[++i] ?? '').split(',').filter(Boolean);
    else throw new Error(`unknown argument ${arg}`);
  }
  if (opts.recordModes && opts.decisions) throw new Error('--record-modes and --decisions are separate variants: pass one');
  return opts;
}

export function selectProjects(only, recordModes = false, decisions = false) {
  const all = decisions ? DECISION_PROJECTS : recordModes ? RECORD_MODE_PROJECTS : PROJECTS;
  if (!only) return all;
  const unknown = only.filter((name) => !all.some((p) => p.name === name));
  if (unknown.length > 0 || only.length === 0) throw new Error(`--only needs project names from: ${all.map((p) => p.name).join(', ')}`);
  return all.filter((p) => only.includes(p.name));
}

function variantOf({ recordModes, decisions }) {
  if (decisions) return { label: ', decisions variant', defaultCap: DECISIONS_CAP_USD, estimate: (count) => decisionsEstimate(count), measured: `${MAP_BUILD_RATE_USD} USD per map build and ${ORCHESTRATOR_RUN_RATE_USD} USD per orchestrator run` };
  if (recordModes) return { label: ', record-mode variant', defaultCap: RECORD_MODES_CAP_USD, estimate: (count) => (RECORD_MODES_ESTIMATE_USD * count) / RECORD_MODE_PROJECTS.length, measured: 'not measured yet' };
  return { label: '', defaultCap: undefined, estimate: (count) => (ESTIMATE_USD * count) / PROJECTS.length, measured: 'a previous full run cost about $7' };
}

export function renderPlan({ env, projects, claudeBin, recordModes = false, decisions = false }) {
  const variant = variantOf({ recordModes, decisions });
  const cap = resolveCap(env, variant.defaultCap);
  const budgets = planBudgets(cap, projects.length);
  const estimate = variant.estimate(projects.length);
  const lines = [`lantern-delegate end-to-end test${variant.label}: plan`, ''];
  lines.push(`claude binary: ${claudeBin}`, `projects (${projects.length}):`);
  for (const p of projects) {
    lines.push(`  ${p.name} (${p.language}${p.recordMode ? `, record mode ${p.recordMode}` : ''}${p.decisions ? `, decisions ${p.decisions}` : ''}): ${p.task}`);
    if (extrasOf(p).length) lines.push(`    delegate extra: ${extrasOf(p).join(', ')}`);
    if (offOf(p).length) lines.push(`    delegate off: ${offOf(p).join(', ')}`);
    if (orchestratorExtrasOf(p).length) lines.push(`    orchestrator extra: ${orchestratorExtrasOf(p).join(', ')}`);
  }
  lines.push('each session runs with an isolated HOME and extensions config; the real ~/.claude/lantern-extensions.json is fingerprinted before and after');
  if (recordModes) lines.push('each project pins its record mode with LANTERN_RECORD_MODE in its .claude/settings.local.json env, so the three run in parallel without touching any extensions file');
  if (decisions) lines.push('each project starts with an old-style docs/primitives.md and docs/adr/ routed from CLAUDE.md; no prompt or task names primitives, ADRs, decisions.mjs or the skills that hold them, so a pass comes from the skills alone');
  lines.push('', 'per project, in parallel: 1) headless lantern-setup map build, 2) headless orchestrator running lantern-delegate');
  const docs = decisions ? { ...CHECK_DOCS, ...DECISION_CHECK_DOCS } : recordModes ? { ...CHECK_DOCS, ...RECORD_CHECK_DOCS } : CHECK_DOCS;
  lines.push('checks:', ...Object.entries(docs).map(([name, doc]) => `  ${name}: ${doc}`));
  if (decisions) lines.push('', `the report ends with a stage table per project (text and JSON): ${STAGES.join(', ')}; each row says what was read, used or updated by id and whether it passed, from the transcripts and the pushed branch`);
  lines.push('', `estimated cost: about $${estimate.toFixed(2)} (${variant.measured})`);
  lines.push(`cost cap: $${cap.toFixed(2)} (E2E_MAX_USD); per call --max-budget-usd: map $${budgets.setup.toFixed(2)}, run $${budgets.run.toFixed(2)}`);
  return { cap, budgets, text: lines.join('\n') };
}
