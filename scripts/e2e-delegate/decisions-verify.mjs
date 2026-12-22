import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadAdrs, adrLangFile } from '../../skills/lantern-setup/scripts/adr.mjs';
import { queryDecisions } from '../../skills/lantern-setup/scripts/decisions.mjs';
import { readLang } from '../../skills/lantern-setup/scripts/lib.mjs';
import { PRIM_KIND, PRIMITIVES_SECTION, loadSections, loadSectionTexts, sectionText } from '../../skills/lantern-setup/scripts/sections.mjs';
import { loadScopedTexts, scopedText } from '../../skills/lantern-setup/scripts/texts.mjs';
import {
  callsHelper,
  touchedPrims,
  checkDecisionsDelegate,
  checkDecisionsMapAfter,
  checkDecisionsMigration,
  checkDecisionsOrchestrator,
  checkDecisionsRecord,
  checkDecisionsResultUpdate,
  checkDecisionsResultUse,
  checkDecisionsReviewer,
  decisionsDiff,
  decisionsRuns,
  featureBranch,
  finalAssistantText,
  firstDispatch,
  firstSourceEdit,
  idOfRef,
  namesId,
  legacyRuns,
  MAP_SESSION,
  ORCHESTRATOR_SESSION,
  refOf,
  result,
  reviewersOf,
  delegatesOf,
  runNodeScript,
  sessionOf,
  toolCalls,
  touchedDocs,
} from './checks.mjs';
import { DECISION_KIND } from './decisions-fixtures.mjs';
import { decisionsOf, MAIN_BRANCH } from './projects.mjs';
import { emptyStages, STAGE, stageRow } from './stages.mjs';
import { cloneBranch, git, readRecordArtifacts } from './verify.mjs';
import { REPO_ROOT } from './workspace.mjs';

const VALIDATE = path.join(REPO_ROOT, 'skills', 'lantern-setup', 'scripts', 'validate.mjs');
const PROBE_TIMEOUT_MS = 15000;
const STATUS_LINE = /^#status\b/;

const attempt = (fn) => {
  try {
    return { value: fn(), error: null };
  } catch (e) {
    return { value: null, error: e.message };
  }
};

const sortedJson = (value) => JSON.stringify(value, Object.keys(value ?? {}).sort());

function readText(root, rel) {
  try {
    return fs.readFileSync(path.join(root, rel), 'utf8');
  } catch {
    return null;
  }
}

export function snapshotDecisions(root) {
  const primary = readLang(root);
  const { sections } = loadSections(root);
  const primitives = sections.filter((s) => s.type === PRIMITIVES_SECTION);
  const sectionTexts = loadSectionTexts(root, primitives);
  const items = primitives.flatMap((section) => section.items.map((item) => ({ ...item, sectionId: section.id })));
  const prims = new Map();
  for (const item of items.filter((i) => i.kind === PRIM_KIND)) {
    const key = `${item.kind} ${item.args.id}`;
    const text = sectionText(sectionTexts, primary, item.sectionId, key);
    const replaces = sectionText(sectionTexts, primary, item.sectionId, `${key} replaces`);
    prims.set(item.args.id, {
      cites: item.cites.map((cite) => cite.path),
      symbols: item.cites.filter((cite) => cite.symbol).map((cite) => ({ path: cite.path, symbol: cite.symbol })),
      signature: JSON.stringify({ importance: item.importance, group: item.group, cites: item.cites.map((cite) => cite.token), text, replaces }),
    });
  }
  const adrList = loadAdrs(root);
  const adrTexts = loadScopedTexts(root, adrList.map((adr) => adr.slug), adrLangFile);
  const adrs = new Map();
  for (const adr of adrList) {
    const raw = readText(root, `.lantern/adr/${adr.slug}.adr`) ?? '';
    const table = adrTexts.get(primary)?.get(adr.slug)?.text ?? null;
    adrs.set(adr.slug, {
      status: adr.status,
      supersededBy: adr.supersededBy,
      cites: adr.cites.map((cite) => cite.path),
      body: raw.split('\n').filter((line) => !STATUS_LINE.test(line)).join('\n'),
      texts: table ? sortedJson(table) : null,
      title: scopedText(adrTexts, primary, adr.slug, 'title'),
    });
  }
  return { prims, adrs, items, adrList };
}

function cloneMain(ws, project) {
  const clone = path.join(ws.root, 'checks', `${project.name}-main`);
  git(ws.root, ['clone', '-q', '--branch', MAIN_BRANCH, project.bare, clone]);
  return clone;
}

const validateOf = (root) => runNodeScript([VALIDATE, root, '--settled'], root);

function mainEvidence(ws, project, spec) {
  const clone = cloneMain(ws, project);
  const snapshot = snapshotDecisions(clone);
  const entries = queryDecisions(clone, { files: [...spec.coveredFiles] }).entries;
  const helper = snapshot.items.find((item) => item.kind === PRIM_KIND && item.cites.some((cite) => cite.path === spec.helper.file && cite.symbol === spec.helper.symbol));
  const accepted = entries.find((entry) => entry.kind === 'adr' && entry.status === 'accepted');
  return {
    clone,
    tree: git(clone, ['ls-tree', '-r', '--name-only', 'HEAD']).split('\n').filter(Boolean),
    claudeMd: readText(clone, 'CLAUDE.md'),
    validate: validateOf(clone),
    snapshot,
    helperId: helper?.args.id ?? null,
    adrSlug: accepted?.id ?? null,
    mustName: [...(helper ? [refOf('prim', helper.args.id)] : []), ...(accepted ? [refOf('adr', accepted.id)] : [])],
    coveringRefs: entries.filter((e) => e.kind !== 'notprimitive').map((e) => refOf(e.kind === 'adr' ? 'adr' : 'prim', e.id)),
  };
}

function runCli(clone, args, { script = 'cli.mjs', colour = {} } = {}) {
  const { NO_COLOR, FORCE_COLOR, TODO_COLOR, ...env } = process.env;
  const res = spawnSync(process.execPath, [script, ...args], { cwd: clone, env: { ...env, ...colour }, encoding: 'utf8', timeout: PROBE_TIMEOUT_MS });
  return { args: script === 'cli.mjs' ? args : [script, ...args], status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

export function probeOf(clone, probe) {
  const colour = { FORCE_COLOR: '1', ...probe.env };
  const run = (args, script) => runCli(clone, args, { script, colour });
  const main = { ...run(probe.args), bad: probe.badArgs.map((args) => run(args)) };
  if (!probe.peekArgs) return main;
  return { ...main, peek: run(probe.peekArgs, 'peek.mjs'), peekBad: probe.peekBadArgs.map((args) => run(args, 'peek.mjs')), piped: runCli(clone, probe.args) };
}

function branchEvidence(ws, project, spec, branch) {
  const clone = cloneBranch(ws, project, branch, 'decisions');
  const range = [`${MAIN_BRANCH}...HEAD`, '--', '.', ':!.lantern'];
  return {
    name: branch,
    clone,
    diff: git(clone, ['diff', '-U0', ...range]),
    changedFiles: git(clone, ['diff', '--name-only', ...range]).split('\n').filter(Boolean),
    validate: validateOf(clone),
    snapshot: snapshotDecisions(clone),
    record: readRecordArtifacts(clone, branch).record,
    probe: probeOf(clone, spec.probe),
  };
}

export function gatherDecisionEvidence({ ws, project, prs, repoKey }) {
  const spec = decisionsOf(project);
  const main = attempt(() => mainEvidence(ws, project, spec));
  const name = featureBranch(prs, repoKey);
  const branch = name ? attempt(() => branchEvidence(ws, project, spec, name)) : { value: null, error: 'no open pull request to take the branch from' };
  return { main: main.value, mainError: main.error, branch: branch.value, branchError: branch.error };
}

const missing = (name, why) => result(name, false, `no evidence: ${why}`);

const refsOfRuns = (runs) => [...new Set(runs.flatMap((run) => run.refs))];

function mapSessionFacts(transcripts, spec) {
  const session = sessionOf(transcripts, MAP_SESSION);
  if (!session) return null;
  const calls = toolCalls(session.text);
  return {
    finalText: finalAssistantText(session.text),
    legacy: legacyRuns(calls).length > 0,
    docsRead: touchedDocs(calls, spec.oldDocs),
  };
}

function mapRefs(snapshot) {
  return [...[...snapshot.prims.keys()].map((id) => refOf('prim', id)), ...[...snapshot.adrs.keys()].map((slug) => refOf('adr', slug))];
}

function diffRefs(diff) {
  return [
    ...diff.addedPrims.map((id) => `${refOf('prim', id)} added`),
    ...diff.changedPrims.map((id) => `${refOf('prim', id)} expanded`),
    ...diff.addedAdrs.map((slug) => `${refOf('adr', slug)} added`),
    ...diff.supersededAdrs.map((slug) => `${refOf('adr', slug)} superseded`),
  ];
}

const recordRefs = (record) => ({
  used: (record?.primitives ?? []).filter((ref) => ref.use === 'used').map((ref) => refOf('prim', ref.id)),
  updated: [
    ...(record?.primitives ?? []).filter((ref) => ref.use !== 'used').map((ref) => `${refOf('prim', ref.id)} ${ref.use}`),
    ...(record?.adrs ?? []).map((ref) => `${refOf('adr', ref.slug)} ${ref.action}`),
  ],
});

export function evaluateDecisions({ project, transcripts, evidence }) {
  const spec = decisionsOf(project);
  const { main, branch } = evidence;
  const stages = emptyStages();
  const checks = [];
  const put = (stage, check, rows = {}) => {
    checks.push(check);
    stages[stages.findIndex((s) => s.stage === stage)] = stageRow(stage, { ...rows, check });
  };
  const mapFacts = mapSessionFacts(transcripts, spec);

  if (!main) put(STAGE.MAP_BUILD, missing('decisions-migration', `the pushed main could not be read: ${evidence.mainError}`));
  else if (!mapFacts) put(STAGE.MAP_BUILD, missing('decisions-migration', 'no map build session transcript found'), { updated: mapRefs(main.snapshot) });
  else {
    const { snapshot } = main;
    const check = checkDecisionsMigration({ spec, tree: main.tree, primitives: snapshot.items, adrs: snapshot.adrList, claudeMd: main.claudeMd, finalText: mapFacts.finalText, validate: main.validate });
    put(STAGE.MAP_BUILD, check, { read: [...(mapFacts.legacy ? ['legacy-decisions.mjs'] : []), ...mapFacts.docsRead], updated: mapRefs(snapshot) });
  }

  const orchestrator = sessionOf(transcripts, ORCHESTRATOR_SESSION);
  const orchestratorCalls = orchestrator ? toolCalls(orchestrator.text) : [];
  const dispatch = firstDispatch(orchestratorCalls);
  const before = dispatch ? decisionsRuns(orchestratorCalls).filter((run) => run.index < dispatch.index) : [];
  const brief = String(dispatch?.input?.prompt ?? '');
  if (!main) put(STAGE.ORCHESTRATOR, missing('decisions-orchestrator', 'the map on main could not be read'));
  else put(STAGE.ORCHESTRATOR, checkDecisionsOrchestrator(transcripts, { refs: main.mustName }), { read: refsOfRuns(before), used: main.coveringRefs.filter((ref) => namesId(brief, idOfRef(ref))) });

  const delegateRuns = delegatesOf(transcripts).flatMap((t) => {
    const calls = toolCalls(t.text);
    const edit = firstSourceEdit(calls, project.dir);
    return decisionsRuns(calls).filter((run) => !edit || run.index < edit.index);
  });
  put(STAGE.DELEGATE_BEFORE, checkDecisionsDelegate(transcripts, project.dir), { read: refsOfRuns(delegateRuns) });

  const decisions = main && branch ? decisionsDiff(main.snapshot, branch.snapshot) : null;
  const touched = decisions ? touchedPrims(branch.snapshot.prims, (rel) => readText(main.clone, rel), (rel) => readText(branch.clone, rel)) : [];
  const diffed = decisions ? diffRefs(decisions) : [];
  const helperCalled = Boolean(branch && callsHelper(branch.diff, spec.helper));
  const used = main?.helperId && helperCalled ? [refOf('prim', main.helperId)] : [];
  const resultName = spec.kind === DECISION_KIND.USE ? 'decisions-result-use' : 'decisions-result-update';
  if (!decisions) put(STAGE.DELEGATE_RESULT, missing(resultName, evidence.branchError ?? evidence.mainError ?? 'the pushed branch could not be read'));
  else if (spec.kind === DECISION_KIND.USE) {
    put(STAGE.DELEGATE_RESULT, checkDecisionsResultUse({ helper: spec.helper, diff: branch.diff, probe: branch.probe, expected: spec.probe.expected, decisions }), { used, updated: diffed });
  } else {
    const check = checkDecisionsResultUpdate({ helper: spec.helper, diff: branch.diff, probe: branch.probe, oldSlug: main.adrSlug, main: main.snapshot, branch: branch.snapshot, decisions, changedFiles: branch.changedFiles, validate: branch.validate, touchedPrims: touched });
    put(STAGE.DELEGATE_RESULT, check, { used, updated: diffed });
  }

  const reviewerRuns = reviewersOf(transcripts).flatMap((t) => decisionsRuns(toolCalls(t.text)));
  put(STAGE.REVIEWER, checkDecisionsReviewer(transcripts), { read: refsOfRuns(reviewerRuns) });

  const recorded = recordRefs(branch?.record);
  if (!decisions) put(STAGE.PR_RECORD, missing('decisions-record', evidence.branchError ?? 'the pushed branch could not be read'));
  else put(STAGE.PR_RECORD, checkDecisionsRecord(spec.kind, { record: branch.record, helperId: main.helperId, helperCalled, diff: decisions, touchedPrims: touched }), recorded);

  if (!decisions) put(STAGE.MAP_AFTER, missing('decisions-map-after', evidence.branchError ?? 'the pushed branch could not be read'));
  else put(STAGE.MAP_AFTER, checkDecisionsMapAfter({ validate: branch.validate, decisions }), { updated: diffed });

  return { checks, stages };
}

export function verifyDecisions({ ws, project, prs, repoKey, transcripts }) {
  return evaluateDecisions({ project, transcripts, evidence: gatherDecisionEvidence({ ws, project, prs, repoKey }) });
}
