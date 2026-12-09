import { CHECK_DOCS, RECORD_CHECK_DOCS } from './checks.mjs';
import { extrasOf, offOf, orchestratorExtrasOf, PROJECTS, RECORD_MODE_PROJECTS } from './projects.mjs';
import { ESTIMATE_USD, planBudgets, RECORD_MODES_CAP_USD, RECORD_MODES_ESTIMATE_USD, resolveCap } from './report.mjs';

export const USAGE = `usage: pnpm run e2e:delegate -- --yes [--dry-run] [--keep] [--only name,name] [--record-modes]
  Reruns the lantern-delegate end-to-end test on four fresh dummy projects with a mock Bitbucket,
  a fake ssh and headless Claude sessions. It spends real money, so it refuses to start without
  --yes (or E2E_YES=1). --dry-run prints the plan and exits without spawning claude.
  E2E_MAX_USD sets the cost cap in USD (default 12, 9 with --record-modes), CLAUDE_BIN the claude
  binary, --keep keeps the temp projects and the session transcripts, --only runs a subset of the projects.
  --record-modes runs three fresh projects instead, one per record mode (flow, ledger, both), each pinned
  to its mode with LANTERN_RECORD_MODE in its own settings, and checks every delegate followed its mode's rules.`;

export function parseArgs(argv, env) {
  const opts = { yes: env.E2E_YES === '1', dryRun: false, keep: false, only: null, help: false, recordModes: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') continue;
    if (arg === '--yes') opts.yes = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--keep') opts.keep = true;
    else if (arg === '--record-modes') opts.recordModes = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--only') opts.only = (argv[++i] ?? '').split(',').filter(Boolean);
    else throw new Error(`unknown argument ${arg}`);
  }
  return opts;
}

export function selectProjects(only, recordModes = false) {
  const all = recordModes ? RECORD_MODE_PROJECTS : PROJECTS;
  if (!only) return all;
  const unknown = only.filter((name) => !all.some((p) => p.name === name));
  if (unknown.length > 0 || only.length === 0) throw new Error(`--only needs project names from: ${all.map((p) => p.name).join(', ')}`);
  return all.filter((p) => only.includes(p.name));
}

export function renderPlan({ env, projects, claudeBin, recordModes = false }) {
  const cap = resolveCap(env, recordModes ? RECORD_MODES_CAP_USD : undefined);
  const budgets = planBudgets(cap, projects.length);
  const [fullSet, fullEstimate] = recordModes ? [RECORD_MODE_PROJECTS, RECORD_MODES_ESTIMATE_USD] : [PROJECTS, ESTIMATE_USD];
  const estimate = (fullEstimate * projects.length) / fullSet.length;
  const lines = [`lantern-delegate end-to-end test${recordModes ? ', record-mode variant' : ''}: plan`, ''];
  lines.push(`claude binary: ${claudeBin}`, `projects (${projects.length}):`);
  for (const p of projects) {
    lines.push(`  ${p.name} (${p.language}${p.recordMode ? `, record mode ${p.recordMode}` : ''}): ${p.task}`);
    if (extrasOf(p).length) lines.push(`    delegate extra: ${extrasOf(p).join(', ')}`);
    if (offOf(p).length) lines.push(`    delegate off: ${offOf(p).join(', ')}`);
    if (orchestratorExtrasOf(p).length) lines.push(`    orchestrator extra: ${orchestratorExtrasOf(p).join(', ')}`);
  }
  lines.push('each session runs with an isolated HOME and extensions config; the real ~/.claude/lantern-extensions.json is fingerprinted before and after');
  if (recordModes) lines.push('each project pins its record mode with LANTERN_RECORD_MODE in its .claude/settings.local.json env, so the three run in parallel without touching any extensions file');
  lines.push('', 'per project, in parallel: 1) headless lantern-setup map build, 2) headless orchestrator running lantern-delegate');
  const docs = recordModes ? { ...CHECK_DOCS, ...RECORD_CHECK_DOCS } : CHECK_DOCS;
  lines.push('checks:', ...Object.entries(docs).map(([name, doc]) => `  ${name}: ${doc}`));
  lines.push('', `estimated cost: about $${estimate.toFixed(2)} (${recordModes ? 'not measured yet' : 'a previous full run cost about $7'})`);
  lines.push(`cost cap: $${cap.toFixed(2)} (E2E_MAX_USD); per call --max-budget-usd: map $${budgets.setup.toFixed(2)}, run $${budgets.run.toFixed(2)}`);
  return { cap, budgets, text: lines.join('\n') };
}
