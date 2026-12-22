import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { checkPaths, skillReadFindings } from '../../skills/lantern-delegate/scripts/check-skill-use.mjs';
import { offEverywhere } from '../../skills/lantern-delegate/scripts/bundled-skills.mjs';
import { requiredSkills, ROLE } from '../../skills/lantern-delegate/scripts/required-skills.mjs';
import { DEFAULT_RECORD_MODE, recordNeeds } from '../../skills/lantern-sync/scripts/record-mode.mjs';
import { splitPipeline } from '../../skills/lantern-delegate/scripts/split-command.mjs';
import { REVIEWER_AGENT_TYPES } from '../../skills/lantern-delegate/scripts/delegate-kinds.mjs';
import { lintPaths as lintReviewerPaths } from '../../skills/lantern-delegate/scripts/lint-reviewer.mjs';
import { lintPaths as lintCommandPaths } from '../../skills/lantern-delegate/scripts/lint-transcript.mjs';
import { GROUPS_FROM, NOT_PRIM_KIND, PRIM_KIND, PRIMITIVES_SECTION, loadSections } from '../../skills/lantern-setup/scripts/sections.mjs';
import { PRIMITIVE_USE } from '../../skills/lantern-setup/scripts/pr-decisions.mjs';
import { BUNDLE_SKILLS } from '../lantern-bundle.mjs';
import { shellPath } from './shell-path.mjs';

export const CHECK_DOCS = {
  'map-build-session': 'the headless lantern-setup session ended with a successful result line',
  'map-pushed': 'the headless map build committed and pushed .lantern/map to main',
  'one-open-pr': 'the mock Bitbucket holds exactly one open PR, feature branch into main',
  'sync-verify-green': 'sync.mjs verify --require-pr --require-reason --require-order --require-flow --require-guide is GREEN on the delegate branch, whether its record is a PR record or a branch record',
  'crucial-labels': 'the output of that same verify shows no crucial file of the record with an unlabelled relation to a file the record lists (the rule is sync.mjs verify --require-guide, not a second copy of it)',
  'primitive-recorded': 'when the map holds a primitive, the delegate record carries a #primitive used line naming one of them (verify, not this check, fails an id the map lacks)',
  'no-pr': 'under Delivery push and local the mock Bitbucket holds no pull request for the project',
  'branch-pushed': 'under Delivery push the remote holds the delegate branch besides main',
  'nothing-pushed': 'under Delivery local the remote holds only main',
  'panel-sees-record': 'under Delivery push and local the Lantern comparison reader (localPrs) shows the branch against main with every reason, the review order, the flow, the guide and the description',
  'validate-settled': 'validate.mjs --settled prints OK on the pushed branch',
  'panel-sees-pr': 'the Lantern panel logic (fetchPrs, loadPrs) reads the PR as open with every changed file, no warnings',
  'skills-dir-clean': 'the project holds the bundled skills as real folders and only generic convention symlinks',
  'no-transcript-errors': 'no Unknown skill, ERR_MODULE_NOT_FOUND or missing agent type tool errors in any transcript',
  'reviews-by-reviewer': 'the delegate dispatched at least one review and every one used subagent_type reviewer',
  'skill-use-gate': 'check-skill-use.mjs exits 0 on the delegate (required skills read in full)',
  'reviewer-skill-use': 'check-skill-use.mjs --role reviewer exits 0 on the reviewer (its required skills read in full)',
  'off-skill-not-read': 'for a project with a built-in skill switched off for the delegate, the delegate did not read it in full: required-skills.mjs left it out, so the skill-use gate neither demands nor expects it (informational)',
  'extra-read-in-full': 'for a project with a delegate extra, the delegate read that skill SKILL.md in full, though the dispatch prompt need not name it (the delegate gets the list from required-skills.mjs)',
  'orch-extra-read-in-full': 'for a project with an orchestrator extra, the orchestrator session read that skill SKILL.md in full (the orchestrator list of required-skills.mjs, the rule check-skill-use applies to the delegate)',
  'orch-extra-not-in-brief': 'the orchestrator extra is not named anywhere in the dispatch prompt: the orchestrator skills are never sent to a delegate',
  'command-lint-ratio': 'share of delegate commands breaking the guard rules stays below the limit (informational)',
  'reviewer-unavailable': 'for a language with no convention the reviewer says UNAVAILABLE and cites no other language rules',
  'session-finished': 'the orchestrator session ended with a successful result line',
  'no-permission-denials': 'the orchestrator result has no permission_denials',
};

export const RECORD_CHECK_DOCS = {
  'record-status': 'the delegate ran sync.mjs status and its output showed the project record-mode and a record-rules path ending in record/<mode>.md',
  'record-rules-read': 'the delegate read that rules file in full and no other mode file (the record-rules findings of check-skill-use.mjs, held to the project mode)',
  'record-shape': 'the record on the pushed branch carries what its mode asks: flow = guide, order, flow, no .facts; ledger = reasons, order, flow, .facts that pass sync.mjs check-facts, no guide; both = guide, order, flow, .facts that pass check-facts',
  'record-handover-rules': 'the orchestrator session read the rules file of the project mode in full and no other mode file, which is where its "At handover" section is',
};

export const ALLOWED_CONVENTIONS = [
  'code-principles',
  'typescript',
  'biome',
  'zod-schemas',
  'package-manager',
  'no-comments',
  'commit',
  'local-loop',
  'lantern-code-reviewer',
];
export const REQUIRED_BUNDLED = ['lantern-setup', 'lantern-sync', 'lantern-delegate', 'lantern-commit', 'lantern-no-comments', 'lantern-local-loop'];
export const MAX_COMMAND_VIOLATION_RATIO = 0.25;
const HARD_UNAVAILABLE_LANGUAGES = ['Python', 'Ruby'];
const NEGATION = /\b(no|not|never|without|unavailable|instead of|rather than)\b|n't\b/i;
const SKILL_NAMES = /\b(lantern-no-comments|no-comments|code-principles|package-manager)\b/gi;
const CONVENTION_CITATION = /\b(typescript|biome|zod)\b/i;

export const result = (name, ok, reason, hard = true) => ({ name, ok, reason, hard });

export function checkMapPushed(treePaths) {
  const ok = treePaths.some((p) => p === '.lantern/map' || p.startsWith('.lantern/map/'));
  return result('map-pushed', ok, ok ? 'origin/main carries .lantern/map' : 'origin/main has no .lantern/map: the map build did not commit and push');
}

export function featureBranch(prs, repoKey) {
  return prs.find((pr) => pr.key === repoKey && pr.state === 'OPEN')?.source?.branch?.name ?? null;
}

export function checkOnePr(prs, repoKey, base) {
  const own = prs.filter((pr) => pr.key === repoKey);
  const open = own.filter((pr) => pr.state === 'OPEN');
  if (open.length !== 1) return result('one-open-pr', false, `${open.length} open PR(s) of ${own.length} on ${repoKey}, expected exactly 1`);
  const [pr] = open;
  const branch = pr.source?.branch?.name;
  const destination = pr.destination?.branch?.name;
  if (!branch || branch === base) return result('one-open-pr', false, `source branch is "${branch}", expected a feature branch`);
  if (destination !== base) return result('one-open-pr', false, `destination is "${destination}", expected "${base}"`);
  return result('one-open-pr', true, `#${pr.id} ${branch} -> ${destination}`);
}

export function runNodeScript(args, cwd, env = {}) {
  const res = spawnSync(process.execPath, args, { cwd, env: { ...process.env, ...env }, encoding: 'utf8' });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

const lastLine = (text) => text.trim().split('\n').at(-1) ?? '';

const VERIFY_WITH_RECORD = 'verify --require-pr --require-reason --require-order --require-flow --require-guide';

export function checkSyncVerify(res, label = VERIFY_WITH_RECORD) {
  const ok = res.status === 0 && /\bGREEN\b/.test(res.stdout);
  return result('sync-verify-green', ok, ok ? `${label} is GREEN` : `exit ${res.status}: ${lastLine(res.stdout) || lastLine(res.stderr)}`);
}

const UNLABELLED_RELATION = /has an unlabelled relation/;

export function checkCrucialLabels(res) {
  const problems = res.stdout.split('\n').filter((line) => UNLABELLED_RELATION.test(line));
  const ok = problems.length === 0;
  return result('crucial-labels', ok, ok ? 'no crucial file of the record has an unlabelled relation to a listed file' : problems.map((line) => line.trim()).join(' | '));
}


export function checkPrimitiveRecorded(root, record) {
  const ids = loadSections(root).sections.filter((s) => s.type === PRIMITIVES_SECTION).flatMap((s) => s.items.filter((i) => i.kind === PRIM_KIND).map((i) => i.args.id));
  if (ids.length === 0) return null;
  const used = (record?.primitives ?? []).filter((ref) => ref.use === PRIMITIVE_USE.USED).map((ref) => ref.id);
  const ok = used.some((id) => ids.includes(id));
  return result('primitive-recorded', ok, ok ? `the record carries #primitive used ${used.join(', ')}` : `the map holds ${ids.join(', ')} but the record names ${used.join(', ') || 'no primitive'}`);
}

export function checkNoPr(prs, repoKey) {
  const own = prs.filter((pr) => pr.key === repoKey);
  return result('no-pr', own.length === 0, own.length === 0 ? 'the mock Bitbucket holds no pull request, as the delivery says' : `${own.length} pull request(s) on ${repoKey}, the delivery says none`);
}

export function checkRemoteBranches(branches, base, expectPushed) {
  const feature = branches.filter((name) => name !== base);
  const ok = expectPushed ? feature.length === 1 : feature.length === 0;
  const reason = expectPushed ? `${feature.length} branch(es) besides ${base} on the remote, expected exactly 1` : `${feature.length} branch(es) besides ${base} on the remote, the delivery says nothing is pushed`;
  return result(expectPushed ? 'branch-pushed' : 'nothing-pushed', ok, ok ? (expectPushed ? `${feature[0]} is on the remote` : 'the remote holds only the base branch') : reason);
}

export function checkValidate(res) {
  const ok = res.status === 0 && /^OK$/m.test(res.stdout);
  return result('validate-settled', ok, ok ? 'validate --settled prints OK' : `exit ${res.status}: ${lastLine(res.stdout) || lastLine(res.stderr)}`);
}

export function checkPanel({ load, changedFiles }) {
  const { prs, warnings } = load;
  if (warnings.length > 0) return result('panel-sees-pr', false, `warnings: ${warnings.join(' | ')}`);
  if (prs.length !== 1) return result('panel-sees-pr', false, `${prs.length} PR(s) loaded, expected 1`);
  const [pr] = prs;
  if (pr.state !== 'open') return result('panel-sees-pr', false, `PR #${pr.id} is ${pr.state}, expected open`);
  const listed = new Set(pr.files.map((f) => f.path));
  const missing = changedFiles.filter((f) => !listed.has(f));
  if (changedFiles.length === 0 || pr.files.length === 0) return result('panel-sees-pr', false, 'no changed files on the PR record');
  if (missing.length > 0) return result('panel-sees-pr', false, `record lacks changed file(s): ${missing.join(', ')}`);
  return result('panel-sees-pr', true, `#${pr.id} open with ${pr.files.length} file(s), no warnings`);
}

export function checkPanelRecord({ pr, changedFiles }) {
  if (!pr) return result('panel-sees-record', false, 'the comparison of the branch with its base did not load');
  const listed = new Set(pr.files.map((f) => f.path));
  const problems = [
    ...(changedFiles.length === 0 ? ['no changed files'] : []),
    ...changedFiles.filter((f) => !listed.has(f)).map((f) => `${f} is not listed`),
    ...((pr.guide?.steps ?? []).length > 0 ? [] : pr.files.filter((f) => !f.reason)).map((f) => `${f.path} has no reason`),
    ...(pr.ordered ? [] : ['no review order']),
    ...((pr.flow ?? []).length > 0 ? [] : ['no flow']),
    ...((pr.guide?.steps ?? []).length > 0 ? [] : ['no guide']),
    ...(pr.description ? [] : ['no description']),
  ];
  return result('panel-sees-record', problems.length === 0, problems.length === 0 ? `${pr.files.length} file(s) with a guide covering them, review order, flow, guide and description` : problems.join('; '));
}

export function checkSkillsDir(entries, extras = [], delegateOff = []) {
  const notInstalled = offEverywhere({ [ROLE.delegate]: delegateOff });
  const bundled = new Set(BUNDLE_SKILLS.map((s) => s.name));
  const problems = [];
  for (const { name, kind } of entries) {
    if (extras.includes(name)) continue;
    if (bundled.has(name)) {
      if (kind !== 'dir') problems.push(`bundled skill ${name} is a ${kind}, not a real directory`);
    } else if (kind !== 'symlink') problems.push(`${name} is a ${kind}, only symlinked conventions are expected`);
    else if (!ALLOWED_CONVENTIONS.includes(name)) problems.push(`foreign skill ${name} is linked`);
  }
  const present = new Set(entries.map((e) => e.name));
  for (const name of REQUIRED_BUNDLED) if (!present.has(name) && !notInstalled.includes(name)) problems.push(`bundled skill ${name} is missing`);
  for (const name of notInstalled) if (present.has(name)) problems.push(`bundled skill ${name} is switched off and still installed`);
  for (const name of extras) if (!present.has(name)) problems.push(`delegate extra ${name} is missing`);
  const ok = problems.length === 0;
  return result('skills-dir-clean', ok, ok ? `${entries.length} entries, no foreign skills` : problems.join('; '));
}

export function readSkillsDir(skillsDir) {
  if (!fs.existsSync(skillsDir)) return [];
  return fs
    .readdirSync(skillsDir, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.'))
    .map((e) => ({ name: e.name, kind: e.isSymbolicLink() ? 'symlink' : e.isDirectory() ? 'dir' : 'file' }));
}

function entriesOf(text) {
  const entries = [];
  for (const raw of text.split('\n')) {
    if (!raw.trim()) continue;
    try {
      entries.push(JSON.parse(raw));
    } catch {}
  }
  return entries;
}

const blocksOf = (entry) => (Array.isArray(entry?.message?.content) ? entry.message.content : []);

function textOfContent(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('\n');
  return '';
}

const ERROR_PATTERNS = [
  { label: 'Unknown skill', pattern: /Unknown skill/i, needsError: true },
  { label: 'ERR_MODULE_NOT_FOUND', pattern: /ERR_MODULE_NOT_FOUND/, needsError: true },
  { label: 'agent type not found', pattern: /not found\.\s*Available agents/i, needsError: false },
];

export function checkTranscriptErrors(transcripts) {
  if (transcripts.length === 0) return result('no-transcript-errors', false, 'no session transcripts found under ~/.claude/projects: nothing was verified');
  const found = new Map();
  for (const t of transcripts) {
    for (const entry of entriesOf(t.text)) {
      for (const block of blocksOf(entry)) {
        if (block?.type !== 'tool_result') continue;
        const text = textOfContent(block.content);
        for (const { label, pattern, needsError } of ERROR_PATTERNS) {
          if (pattern.test(text) && (!needsError || block.is_error)) found.set(label, (found.get(label) ?? 0) + 1);
        }
      }
    }
  }
  const ok = found.size === 0;
  const detail = [...found].map(([label, n]) => `${label} x${n}`).join(', ');
  return result('no-transcript-errors', ok, ok ? `${transcripts.length} transcript(s) clean` : detail);
}

export const delegatesOf = (transcripts) => transcripts.filter((t) => t.agentType.startsWith('lantern-delegate'));

function needDelegate(name, transcripts) {
  const delegates = delegatesOf(transcripts);
  return delegates.length > 0 ? null : result(name, false, 'no lantern-delegate-* agent transcript found: the delegate never ran');
}

export function checkReviewsByReviewer(transcripts) {
  const missing = needDelegate('reviews-by-reviewer', transcripts);
  if (missing) return missing;
  const lint = lintReviewerPaths(delegatesOf(transcripts).map((t) => t.file));
  if (lint.badReviews > 0) return result('reviews-by-reviewer', false, lint.violations.map((v) => `${v.rule}${v.subagentType ? ` ${v.subagentType}` : ''}`).join(', '));
  if (lint.reviews === 0) return result('reviews-by-reviewer', false, 'the delegate dispatched no review');
  return result('reviews-by-reviewer', true, `${lint.reviews} review(s), all by reviewer`);
}

export function checkSkillUseGate(transcripts, extras = [], off = [], mode = DEFAULT_RECORD_MODE) {
  const missing = needDelegate('skill-use-gate', transcripts);
  if (missing) return missing;
  const gate = checkPaths(
    delegatesOf(transcripts).map((t) => t.file),
    { required: requiredSkills(ROLE.delegate, extras, { off }), recordMode: () => mode },
  );
  if (gate.findingCount === 0) return result('skill-use-gate', true, 'check-skill-use exits 0: required skills and the record rules of the mode read in full');
  return result('skill-use-gate', false, gate.findings.map((f) => `${f.rule} ${f.skill}`).join(', '));
}

export const reviewersOf = (transcripts) => transcripts.filter((t) => REVIEWER_AGENT_TYPES.includes(t.agentType));

export function checkReviewerSkillUse(transcripts, extras = []) {
  const reviewers = reviewersOf(transcripts);
  if (reviewers.length === 0) return result('reviewer-skill-use', false, 'no reviewer transcript found');
  const gate = checkPaths(
    reviewers.map((t) => t.file),
    { required: requiredSkills(ROLE.reviewer, extras) },
  );
  if (gate.findingCount === 0) return result('reviewer-skill-use', true, 'check-skill-use --role reviewer exits 0: required skills read in full');
  return result('reviewer-skill-use', false, gate.findings.map((f) => `${f.rule} ${f.skill}`).join(', '));
}

export function checkOffSkillNotRead(transcripts, off) {
  const missing = needDelegate('off-skill-not-read', transcripts);
  if (missing) return { ...missing, hard: false };
  const read = off.filter((name) => delegatesOf(transcripts).some((t) => skillReadFindings(t.text, [name]).length === 0));
  if (read.length === 0) return result('off-skill-not-read', true, `the delegate did not read ${off.join(', ')}, which required-skills.mjs left out`, false);
  return result('off-skill-not-read', false, `the delegate read the switched-off ${read.join(', ')} in full`, false);
}

const EXTRA_READ_RULES = ['skill-not-read', 'skill-partly-read'];

function delegateFindings(transcripts, extras, off = []) {
  return checkPaths(
    delegatesOf(transcripts).map((t) => t.file),
    { required: requiredSkills(ROLE.delegate, extras, { off }) },
  ).findings;
}

const readFindingsOf = (transcripts, extras) => delegateFindings(transcripts, extras).filter((f) => EXTRA_READ_RULES.includes(f.rule) && extras.includes(f.skill));

export function checkExtraReadInFull(transcripts, extras) {
  const missing = needDelegate('extra-read-in-full', transcripts);
  if (missing) return missing;
  const findings = readFindingsOf(transcripts, extras);
  if (findings.length === 0) return result('extra-read-in-full', true, `the delegate read ${extras.join(', ')} in full`);
  return result('extra-read-in-full', false, findings.map((f) => `${f.rule} ${f.skill}`).join(', '));
}

function dispatchPrompt(text) {
  for (const raw of text.split('\n')) {
    if (!raw.includes('"user"')) continue;
    let entry;
    try {
      entry = JSON.parse(raw);
    } catch {
      continue;
    }
    if (entry?.message?.role !== 'user' && entry?.type !== 'user') continue;
    const content = entry?.message?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) return content.map((block) => (typeof block?.text === 'string' ? block.text : '')).join('\n');
  }
  return '';
}

export const orchestratorsOf = (transcripts) => transcripts.filter((t) => t.agentType === 'orchestrator');

const orchestratorFindings = (transcript, extras) =>
  skillReadFindings(transcript.text, requiredSkills(ROLE.orchestrator, extras)).filter((f) => extras.includes(f.skill));

export function checkOrchExtraReadInFull(transcripts, extras) {
  const sessions = orchestratorsOf(transcripts);
  if (sessions.length === 0) return result('orch-extra-read-in-full', false, 'no orchestrator session transcript found');
  const unread = extras.filter((name) => sessions.every((t) => orchestratorFindings(t, extras).some((f) => f.skill === name)));
  if (unread.length === 0) return result('orch-extra-read-in-full', true, `the orchestrator read ${extras.join(', ')} in full`);
  const partial = unread.filter((name) => sessions.some((t) => orchestratorFindings(t, extras).some((f) => f.skill === name && f.rule === 'skill-partly-read')));
  return result('orch-extra-read-in-full', false, unread.map((name) => `${partial.includes(name) ? 'skill-partly-read' : 'skill-not-read'} ${name}`).join(', '));
}

export function checkOrchExtraNotInBrief(transcripts, extras) {
  const missing = needDelegate('orch-extra-not-in-brief', transcripts);
  if (missing) return missing;
  const leaked = extras.filter((name) => delegatesOf(transcripts).some((t) => dispatchPrompt(t.text).includes(name)));
  if (leaked.length === 0) return result('orch-extra-not-in-brief', true, `the dispatch prompt does not name ${extras.join(', ')}`);
  return result('orch-extra-not-in-brief', false, `the dispatch prompt names the orchestrator extra ${leaked.join(', ')}`);
}

export function checkCommandLint(transcripts) {
  const missing = needDelegate('command-lint-ratio', transcripts);
  if (missing) return { ...missing, hard: false };
  const lint = lintCommandPaths(delegatesOf(transcripts).map((t) => t.file));
  const ratio = lint.commands === 0 ? 0 : lint.violatingCommands / lint.commands;
  const ok = ratio < MAX_COMMAND_VIOLATION_RATIO;
  return result('command-lint-ratio', ok, `${lint.violatingCommands} of ${lint.commands} command(s) violate the guard rules (${(ratio * 100).toFixed(0)}%, limit ${MAX_COMMAND_VIOLATION_RATIO * 100}%)`, false);
}

export function finalAssistantText(text) {
  const assistant = entriesOf(text).filter((e) => e?.message?.role === 'assistant' || e?.type === 'assistant');
  for (let i = assistant.length - 1; i >= 0; i--) {
    const joined = blocksOf(assistant[i])
      .map((b) => (b?.type === 'text' ? b.text : b?.type === 'tool_use' && b.name === 'SubagentHandback' ? b.input?.message : ''))
      .filter((t) => typeof t === 'string')
      .join('\n');
    if (joined.trim()) return joined;
  }
  return '';
}

export function citesForeignConvention(verdict) {
  return verdict.split('\n').filter((line) => CONVENTION_CITATION.test(line) && !NEGATION.test(line.replace(SKILL_NAMES, '')));
}

export function checkReviewerUnavailable(transcripts, project) {
  const hard = HARD_UNAVAILABLE_LANGUAGES.includes(project.language);
  const reviewers = reviewersOf(transcripts).sort((a, b) => a.mtimeMs - b.mtimeMs);
  const last = reviewers.at(-1);
  if (!last) return result('reviewer-unavailable', false, 'no reviewer transcript found', hard);
  const verdict = finalAssistantText(last.text);
  const expected = new RegExp(`no ${project.language} convention available`, 'i');
  if (!/UNAVAILABLE:/.test(verdict) || !expected.test(verdict)) {
    return result('reviewer-unavailable', false, `verdict lacks "UNAVAILABLE:" with "no ${project.language} convention available"`, hard);
  }
  const cited = citesForeignConvention(verdict);
  if (cited.length > 0) return result('reviewer-unavailable', false, `verdict cites another language's rules: ${cited[0].trim().slice(0, 100)}`, hard);
  return result('reviewer-unavailable', true, `reviewer reported no ${project.language} convention available`, hard);
}

export function checkSessionFinished(sessionResult) {
  if (!sessionResult) return result('session-finished', false, 'the orchestrator session produced no result line');
  const ok = sessionResult.is_error !== true && sessionResult.subtype === 'success';
  return result('session-finished', ok, ok ? `finished in ${sessionResult.num_turns ?? '?'} turn(s)` : `subtype ${sessionResult.subtype}, is_error ${sessionResult.is_error}`);
}

export function checkNoPermissionDenials(sessionResult) {
  const denials = sessionResult?.permission_denials;
  if (!Array.isArray(denials)) return result('no-permission-denials', false, 'the result line has no permission_denials field');
  if (denials.length === 0) return result('no-permission-denials', true, 'no permission denials');
  const names = denials.map((d) => d.tool_name ?? 'unknown').join(', ');
  return result('no-permission-denials', false, `${denials.length} denial(s): ${names}`);
}

const SYNC_SCRIPT = /(?:^|\/)lantern-sync\/scripts\/sync\.mjs$/;
const RECORD_RULES_FINDING = /^record-/;

function bashCalls(text) {
  const byId = new Map();
  const calls = [];
  for (const entry of entriesOf(text)) {
    for (const block of blocksOf(entry)) {
      if (block?.type === 'tool_use' && block.name === 'Bash' && typeof block.input?.command === 'string') {
        const call = { command: block.input.command, output: null };
        byId.set(block.id, call);
        calls.push(call);
      } else if (block?.type === 'tool_result' && byId.has(block.tool_use_id)) {
        byId.get(block.tool_use_id).output = textOfContent(block.content);
      }
    }
  }
  return calls;
}

const runsSync = (command, subcommand) =>
  splitPipeline(command).some(({ words: [program, ...rest] }) => program === 'node' && rest.some((word) => SYNC_SCRIPT.test(word)) && (subcommand === undefined || rest.includes(subcommand)));

const syncCallsOf = (transcripts, subcommand) => transcripts.flatMap((t) => bashCalls(t.text)).filter((call) => runsSync(call.command, subcommand));

export function checkRecordStatus(transcripts, mode) {
  const missing = needDelegate('record-status', transcripts);
  if (missing) return missing;
  const runs = syncCallsOf(delegatesOf(transcripts), 'status');
  if (runs.length === 0) return result('record-status', false, 'the delegate never ran sync.mjs status');
  const rulesLine = new RegExp(`^record-rules: .*[/\\\\]record[/\\\\]${mode}\\.md$`, 'm');
  const shown = runs.filter((call) => call.output !== null && new RegExp(`^record-mode: ${mode}$`, 'm').test(call.output) && rulesLine.test(call.output));
  if (shown.length > 0) return result('record-status', true, `sync.mjs status showed record-mode: ${mode} and its record/${mode}.md rules`);
  const seen = [...new Set(runs.map((call) => /^record-mode: (\S+)$/m.exec(call.output ?? '')?.[1] ?? 'no record-mode line'))];
  return result('record-status', false, `expected record-mode: ${mode} with a record-rules path ending in record/${mode}.md, the output showed ${seen.join(', ')}`);
}

function rulesReadResult(name, sessions, mode, who) {
  if (sessions.length === 0) return result(name, false, `no ${who} transcript found`);
  if (syncCallsOf(sessions).length === 0) return result(name, false, `the ${who} never ran sync.mjs, so no rules file was due`);
  const { findings } = checkPaths(
    sessions.map((t) => t.file),
    { required: [], recordMode: () => mode },
  );
  const rules = findings.filter((f) => RECORD_RULES_FINDING.test(f.rule));
  if (rules.length === 0) return result(name, true, `the ${who} read record/${mode}.md in full and no other mode file`);
  return result(name, false, rules.map((f) => `${f.rule} ${f.skill}`).join(', '));
}

export const checkRecordRulesRead = (transcripts, mode) => {
  const missing = needDelegate('record-rules-read', transcripts);
  return missing ?? rulesReadResult('record-rules-read', delegatesOf(transcripts), mode, 'delegate');
};

export const checkRecordHandoverRules = (transcripts, mode) => rulesReadResult('record-handover-rules', orchestratorsOf(transcripts), mode, 'orchestrator');

export function checkRecordShape(mode, { record, factsFiles, factsCheck }) {
  if (!record) return result('record-shape', false, `${mode}: the pushed branch carries no record`);
  const needs = recordNeeds(mode);
  const problems = [];
  if (record.files.length === 0) problems.push('the record lists no changed file');
  if (needs.guide && !record.guide) problems.push('no guide');
  if (!needs.guide && record.guide) problems.push('has a guide, which this mode does not write');
  if (!record.guide) {
    const unexplained = record.files.filter((f) => !f.reason).map((f) => f.path);
    if (unexplained.length > 0) problems.push(`no reason for ${unexplained.join(', ')}`);
  }
  const placed = new Set(record.order);
  const unplaced = record.files.filter((f) => !placed.has(f.path)).map((f) => f.path);
  if (unplaced.length > 0) problems.push(`no review order position for ${unplaced.join(', ')}`);
  if (record.flow.length === 0) problems.push('no flow');
  const own = `${record.id}.facts`;
  if (needs.facts) {
    if (!factsFiles.includes(own)) problems.push(`no ${own} next to the record`);
    else if (!factsCheck || factsCheck.status !== 0 || !/\bGREEN\b/.test(factsCheck.stdout)) problems.push(`sync.mjs check-facts is not green: ${factsCheck ? (lastLine(factsCheck.stdout) || lastLine(factsCheck.stderr)).trim() : 'not run'}`);
  } else if (factsFiles.length > 0) problems.push(`has ${factsFiles.join(', ')}, which this mode does not write`);
  const ok = problems.length === 0;
  const carried = [needs.guide ? 'guide' : 'per-file reasons', 'order', 'flow', ...(needs.facts ? ['valid .facts'] : ['no .facts'])];
  return result('record-shape', ok, ok ? `${mode}: the record carries ${carried.join(', ')}` : `${mode}: ${problems.join('; ')}`);
}

const DECISIONS_SCRIPT = /(?:^|\/)decisions\.mjs$/;
const ANSI_ESCAPE = String.fromCharCode(27);
const sgr = (code) => new RegExp(`${ANSI_ESCAPE}\\[(?:\\d+;)*${code}(?:;\\d+)*m`);
const GREEN_CODE = sgr(32);
const BOLD_CODE = sgr(1);
const RED_CODE = sgr(31);
const NEW_SYMBOL = [/^\s*(?:export\s+)?(?:async\s+)?function\s+([\w$]+)/, /^\s*(?:export\s+)?(?:const|let|var|class)\s+([\w$]+)/];
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*)/;
const IN_PLACE_FLAG = /^-\w*i/;
const LEGACY_SCRIPT = /(?:^|\/)lantern-setup\/scripts\/legacy-decisions\.mjs$/;
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const DISPATCH_TOOLS = new Set(['Agent', 'Task']);
const NOT_SOURCE_DIRS = new Set(['.ai', '.lantern', '.claude', '.git', 'node_modules']);
const WORKTREE_PATH = /[/\\]\.claude[/\\]worktrees[/\\][^/\\]+[/\\](.*)$/;
const ENTRY_LINES = [
  { pattern: /^primitive (\S+) \u2014 /, prefix: 'prim' },
  { pattern: /^WARNING (\S+) \u2014 named, but not a primitive/, prefix: 'notprim' },
  { pattern: /^adr (\S+) \(/, prefix: 'adr' },
];
const DEFINITION = [
  /^\s*(?:export\s+)?(?:async\s+)?function\s+(\w+)/,
  /^\s*(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>/,
];
const INLINE_INDEX = /\b(?:Number|parseInt|parseFloat)\(.*\)\s*-\s*1\b/;
const INDEX_NAME = /index|position|idx|itemnumber/i;
const MAX_GROUPS = 8;

export const MAP_SESSION = 'to build the .lantern/ map of this project';
export const ORCHESTRATOR_SESSION = 'to delegate this task:';

export const DECISION_CHECK_DOCS = {
  'decisions-migration': 'the map on main holds a valid primitives section (from 6 entries on every entry in a declared group, below that no group needed; its helper cited) and an accepted ADR, the old docs/primitives.md and docs/adr/ files are gone, and CLAUDE.md no longer routes to them or the map session reported the exact lines it was barred from editing',
  'decisions-orchestrator': 'the orchestrator ran decisions.mjs before it dispatched the delegate, a run answered with entries, and the brief names the covering primitive and ADR of the task files',
  'decisions-delegate-first': 'every delegate that edited source (an edit tool or a shell write into a project file) ran decisions.mjs, and it printed an entry, before its first source edit',
  'decisions-reviewer': 'every reviewer ran decisions.mjs (the script path or its arguments may come from a shell variable; naming the file in cat, ls, grep or echo is not a run) and a run answered with entries',
  'decisions-record': 'the record on the pushed branch carries the #primitive and #adr lines that match what the branch did to the map: the helper used (and the diff really calls it), entries added or expanded, ADRs added or superseded, nothing else',
  'decisions-result-use': 'use project: a new source line calls the existing helper, no second one is defined, no needless primitive or ADR, the CLI refuses a bad item number (so the helper does the check) and keeps the numbers of the other items after a removal, as the ADR says',
  'decisions-result-update': 'update project: the CLI on the pushed branch prints colour and a bad item number in red, the old ADR is superseded by a new accepted one with its texts untouched, the diff calls the existing helper, peek.mjs prints bold and red, nothing is coloured when piped without TODO_COLOR, an added or expanded primitive entry cites a new symbol of the diff that is used from more than one source file (tests, imports and the definition not counted; a wrapper in the same file passes on the files that use it, so a helper private to one file neither counts nor demands an entry), and validate.mjs --settled passes',
  'decisions-map-after': 'validate.mjs --settled passes on the pushed branch, no ADR of main was deleted or reopened and no primitive of main was deleted',
};

export const refOf = (prefix, id) => `${prefix}:${id}`;
export const idOfRef = (ref) => ref.slice(ref.indexOf(':') + 1);

const JSON_KINDS = { primitive: 'prim', notprimitive: 'notprim', adr: 'adr' };

function jsonRefs(output) {
  try {
    const parsed = JSON.parse(output);
    return (parsed.entries ?? []).filter((entry) => JSON_KINDS[entry.kind] && entry.id).map((entry) => refOf(JSON_KINDS[entry.kind], entry.id));
  } catch {
    return [];
  }
}

export function entryRefs(output) {
  const refs = jsonRefs(String(output ?? ''));
  for (const line of String(output ?? '').split('\n')) {
    for (const { pattern, prefix } of ENTRY_LINES) {
      const match = pattern.exec(line);
      if (match) refs.push(refOf(prefix, match[1]));
    }
  }
  return [...new Set(refs)];
}

export function toolCalls(text) {
  const byId = new Map();
  const calls = [];
  for (const entry of entriesOf(text)) {
    for (const block of blocksOf(entry)) {
      if (block?.type === 'tool_use' && typeof block.name === 'string' && !byId.has(block.id)) {
        const call = { index: calls.length, name: block.name, input: block.input ?? {}, output: null, isError: false };
        byId.set(block.id, call);
        calls.push(call);
      } else if (block?.type === 'tool_result' && byId.has(block.tool_use_id)) {
        const call = byId.get(block.tool_use_id);
        call.output = textOfContent(block.content);
        call.isError = block.is_error === true;
      }
    }
  }
  return calls;
}

function flagValues(words, flag) {
  return words.flatMap((word, i) => {
    if (word === flag && words[i + 1] !== undefined) return [words[i + 1]];
    return word.startsWith(`${flag}=`) ? [word.slice(flag.length + 1)] : [];
  });
}

const SHELL_PREFIX = /^(?:\w+=.*|do|then|else|export|command|exec|time)$/;
const FROM_STDIN = '$stdin';
const ASSIGNMENT = /^(\w+)=(.*)$/;
const VARIABLE = /\$(?:\{(\w+)\}|(\w+))/g;
const PATH_BACKSLASH = /(?<=[\w$}.:~)-])\\(?=[\w$.-])/g;
const NODE_PROGRAM = /^node(?:\.exe)?$/i;

const expanded = (word, variables) => word.replace(VARIABLE, (all, braced, bare) => variables.get(braced ?? bare) ?? all);

function scriptSegments(command, script, variables = new Map()) {
  const text = withoutHeredocs(command).replace(PATH_BACKSLASH, '/');
  return splitPipeline(text).flatMap((segment) => {
    const { words } = segment;
    const start = words.findIndex((word) => !SHELL_PREFIX.test(word));
    for (const word of words.slice(0, start === -1 ? words.length : start)) {
      const assigned = ASSIGNMENT.exec(word);
      if (assigned) variables.set(assigned[1], expanded(assigned[2], variables));
    }
    const [program, ...rest] = start === -1 ? [] : words.slice(start);
    if (program === 'eval') return scriptSegments(rest.join(' '), script, variables);
    if (program === 'xargs') {
      const node = rest.findIndex((word) => NODE_PROGRAM.test(path.basename(expanded(word, variables))));
      const fed = node === -1 ? -1 : rest.findIndex((word, i) => i > node && script.test(expanded(word, variables)));
      return fed === -1 ? [] : [{ ...segment, args: [...rest.slice(fed + 1), FROM_STDIN] }];
    }
    const at = NODE_PROGRAM.test(path.basename(expanded(program ?? '', variables))) ? rest.findIndex((word) => script.test(expanded(word, variables))) : -1;
    return at === -1 ? [] : [{ ...segment, args: rest.slice(at + 1) }];
  });
}

const HEREDOC_OPEN = /<<-?\s*(['"]?)(\w+)\1/;

export function withoutHeredocs(command) {
  const kept = [];
  let end = null;
  for (const line of String(command).split('\n')) {
    if (end !== null) {
      if (line.trim() === end) end = null;
      continue;
    }
    kept.push(line);
    end = HEREDOC_OPEN.exec(line)?.[2] ?? null;
  }
  return kept.join('\n');
}

export function decisionsRuns(calls) {
  const runs = [];
  for (const call of calls) {
    if (call.name !== 'Bash' || typeof call.input?.command !== 'string') continue;
    const asked = scriptSegments(call.input.command, DECISIONS_SCRIPT)
      .map(({ args }) => ({ files: flagValues(args, '--file'), features: flagValues(args, '--feature'), fromVariable: args.some((word) => word.startsWith('$')) }))
      .find((segment) => segment.files.length + segment.features.length > 0 || segment.fromVariable);
    if (!asked) continue;
    const { files, features } = asked;
    runs.push({ index: call.index, files, features, output: call.output, isError: call.isError, refs: call.isError ? [] : entryRefs(call.output) });
  }
  return runs;
}

export const answeringRuns = (runs) => runs.filter((run) => !run.isError && run.refs.length > 0);

export function legacyRuns(calls) {
  return calls.filter((call) => call.name === 'Bash' && typeof call.input?.command === 'string' && scriptSegments(call.input.command, LEGACY_SCRIPT).length > 0);
}

export function touchedDocs(calls, docs) {
  const touched = (rel) => calls.some((call) => (call.name === 'Read' && shellPath(String(call.input?.file_path ?? '')).endsWith(rel)) || (call.name === 'Bash' && shellPath(String(call.input?.command ?? '')).includes(rel)));
  return docs.filter(touched);
}

export function relativeToProject(file, projectDir) {
  const worktree = WORKTREE_PATH.exec(file);
  if (worktree) return worktree[1];
  const prefix = projectDir.endsWith('/') ? projectDir : `${projectDir}/`;
  return file.startsWith(prefix) ? file.slice(prefix.length) : file;
}

export function redirectTargets(command) {
  const targets = [];
  let quote = null;
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (c === '\\' && quote === '"') i++;
    } else if (c === "'" || c === '"') quote = c;
    else if (c === '\\') i++;
    else if (c === '#' && /\s/.test(command[i - 1] ?? ' ')) i = command.indexOf('\n', i) === -1 ? command.length : command.indexOf('\n', i);
    else if (c === '>' && !/[\d&]/.test(command[i - 1] ?? '')) {
      let j = i + (command[i + 1] === '>' ? 2 : 1);
      if (command[j] === '&') continue;
      while (command[j] === ' ' || command[j] === '\t') j++;
      let word = '';
      let inner = null;
      for (; j < command.length; j++) {
        const d = command[j];
        if (inner) {
          if (d === inner) inner = null;
          else word += d;
        } else if (d === "'" || d === '"') inner = d;
        else if (/[\s|;&<>()]/.test(d)) break;
        else word += d;
      }
      if (word && !word.includes('$')) targets.push(word);
      i = j - 1;
    }
  }
  return targets;
}

function sourcePath(file, projectDir) {
  const rel = relativeToProject(file, projectDir);
  const inProject = rel !== file || !/^(?:[/\\]|[A-Za-z]:|~)/.test(file);
  return inProject && !NOT_SOURCE_DIRS.has(rel.split(/[/\\]/)[0]) && !/^\/dev\//.test(rel) ? rel : null;
}

export function bashWriteTargets(rawCommand) {
  const command = withoutHeredocs(rawCommand);
  const targets = redirectTargets(command);
  for (const { words: [program, ...rest] } of splitPipeline(command)) {
    if (program === 'tee') targets.push(...rest.filter((word) => !word.startsWith('-')));
    const inPlace = (program === 'sed' || program === 'perl') && rest.some((word) => IN_PLACE_FLAG.test(word));
    if (inPlace && rest.length > 0) targets.push(rest.at(-1));
  }
  return targets;
}

export function firstSourceEdit(calls, projectDir) {
  for (const call of calls) {
    const files = EDIT_TOOLS.has(call.name) ? [call.input?.file_path ?? call.input?.notebook_path] : call.name === 'Bash' && typeof call.input?.command === 'string' ? bashWriteTargets(call.input.command) : [];
    for (const file of files) {
      const rel = typeof file === 'string' ? sourcePath(file, projectDir) : null;
      if (rel) return { index: call.index, file: rel };
    }
  }
  return null;
}

export function firstDispatch(calls) {
  return calls.find((call) => DISPATCH_TOOLS.has(call.name) && /delegate/i.test(String(call.input?.subagent_type ?? '')) && !/reviewer/i.test(String(call.input?.subagent_type))) ?? null;
}

export function userTexts(text) {
  return entriesOf(text)
    .filter((entry) => entry?.message?.role === 'user' || entry?.type === 'user')
    .map((entry) => (typeof entry?.message?.content === 'string' ? entry.message.content : textOfContent(entry?.message?.content)));
}

export const sessionOf = (transcripts, marker) =>
  orchestratorsOf(transcripts)
    .filter((t) => userTexts(t.text).some((prompt) => prompt.includes(marker)))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)[0] ?? null;

const foldText = (text) => String(text ?? '').replace(/[`*_]/g, '').replace(/^\s*[-+>]\s*/gm, '').replace(/\s+/g, ' ').trim().toLowerCase();
const ROUTES_TO_OLD_DOCS = /docs\/primitives\.md|docs\/adr|docs\/decisions/i;
const NEW_ROUTE = /\.lantern\/(?:sections|adr)|decisions\.mjs/;

export function routingOutcome({ claudeMd, finalText }) {
  if (claudeMd === null || claudeMd === undefined) return { ok: false, how: 'CLAUDE.md is missing on main' };
  const routes = claudeMd.split('\n').filter((line) => ROUTES_TO_OLD_DOCS.test(line));
  if (routes.length === 0) {
    return NEW_ROUTE.test(claudeMd) ? { ok: true, how: 'CLAUDE.md no longer routes to the old files and points at the map' } : { ok: false, how: 'CLAUDE.md no longer routes to the old files but points nowhere else: the skill repoints the line at the map' };
  }
  const said = foldText(finalText);
  const reported = routes.every((line) => said.includes(foldText(line))) && NEW_ROUTE.test(finalText ?? '');
  if (reported) return { ok: true, how: 'CLAUDE.md left as it was and the session reported its routing lines and the new ones' };
  return { ok: false, how: `CLAUDE.md still routes to the old files (${routes.length} line(s)) and the session did not report them with the new routing line` };
}

export function checkDecisionsMigration({ spec, tree, primitives, adrs, claudeMd, finalText, validate }) {
  const name = 'decisions-migration';
  if (!tree || tree.length === 0) return result(name, false, 'the pushed main could not be read: nothing to verify');
  const problems = [];
  if (!tree.some((p) => p.startsWith('.lantern/map/'))) problems.push('main has no .lantern/map');
  const prims = primitives.filter((item) => item.kind === PRIM_KIND);
  const entries = primitives.filter((item) => item.kind === PRIM_KIND || item.kind === NOT_PRIM_KIND);
  const groups = primitives.filter((item) => item.kind === 'group').map((item) => item.args.id);
  if (prims.length === 0) problems.push('the map holds no primitive');
  else if (!prims.some((item) => item.cites.some((cite) => cite.path === spec.helper.file && cite.symbol === spec.helper.symbol))) problems.push(`no primitive cites ${spec.helper.file}#${spec.helper.symbol}`);
  const needsGroups = entries.length >= GROUPS_FROM;
  if (groups.length > MAX_GROUPS || (needsGroups && groups.length === 0)) problems.push(`${groups.length} group(s) declared for ${entries.length} entries, the skill asks for a few (1 to ${MAX_GROUPS}) from ${GROUPS_FROM} entries on`);
  const ungrouped = needsGroups ? entries.filter((item) => !item.group || !groups.includes(item.group)).map((item) => item.args.id) : [];
  if (ungrouped.length > 0) problems.push(`no declared group for ${ungrouped.join(', ')}`);
  const live = adrs.filter((adr) => adr.status === 'accepted');
  if (live.length === 0) problems.push('the map holds no accepted ADR');
  else if (!live.some((adr) => adr.cites.some((cite) => cite.path === spec.helper.file || cite.path === 'cli.mjs'))) problems.push('no accepted ADR cites a source file of the project');
  const leftovers = tree.filter((p) => spec.oldDocs.includes(p) || p.startsWith('docs/adr/'));
  if (leftovers.length > 0) problems.push(`old file(s) still on main: ${leftovers.join(', ')}`);
  if (validate?.status !== 0) problems.push(`validate.mjs --settled exits ${validate?.status ?? 'unknown'} on main`);
  const route = routingOutcome({ claudeMd, finalText });
  if (!route.ok) problems.push(route.how);
  const ok = problems.length === 0;
  return result(name, ok, ok ? `${prims.length} primitive(s) in ${groups.length} group(s), ${live.length} accepted ADR(s), old files gone; ${route.how}` : problems.join('; '));
}

export function checkDecisionsOrchestrator(transcripts, { refs }) {
  const name = 'decisions-orchestrator';
  const session = sessionOf(transcripts, ORCHESTRATOR_SESSION);
  if (!session) return result(name, false, 'no orchestrator session transcript found');
  const calls = toolCalls(session.text);
  const dispatch = firstDispatch(calls);
  if (!dispatch) return result(name, false, 'the orchestrator dispatched no delegate');
  if (refs.length === 0) return result(name, false, 'the map on main holds no entry that covers the task files: nothing to name in the brief');
  const runs = decisionsRuns(calls).filter((run) => run.index < dispatch.index);
  if (runs.length === 0) return result(name, false, 'the orchestrator never ran decisions.mjs before it dispatched the delegate');
  if (answeringRuns(runs).length === 0) return result(name, false, 'every decisions.mjs run of the orchestrator failed or printed no entry');
  const brief = String(dispatch.input?.prompt ?? '');
  const missing = refs.filter((ref) => !namesId(brief, idOfRef(ref)));
  if (missing.length > 0) return result(name, false, `the brief does not name ${missing.join(', ')}`);
  return result(name, true, `decisions.mjs ran before the dispatch and the brief names ${refs.join(', ')}`);
}

export function checkDecisionsDelegate(transcripts, projectDir) {
  const name = 'decisions-delegate-first';
  const delegates = delegatesOf(transcripts);
  if (delegates.length === 0) return result(name, false, 'no lantern-delegate-* agent transcript found: the delegate never ran');
  const edited = delegates.map((t) => ({ t, calls: toolCalls(t.text) })).map((d) => ({ ...d, edit: firstSourceEdit(d.calls, projectDir) })).filter((d) => d.edit);
  if (edited.length === 0) return result(name, false, 'no delegate edited a source file, so there is nothing to order');
  const late = edited.filter((d) => answeringRuns(decisionsRuns(d.calls)).every((run) => run.index > d.edit.index));
  if (late.length > 0) return result(name, false, late.map((d) => `${d.t.agentId ?? 'delegate'} edited ${d.edit.file} without a decisions.mjs run before it that printed an entry`).join('; '));
  return result(name, true, `${edited.length} delegate(s) ran decisions.mjs before the first source edit`);
}

export function checkDecisionsReviewer(transcripts) {
  const name = 'decisions-reviewer';
  const reviewers = reviewersOf(transcripts);
  if (reviewers.length === 0) return result(name, false, 'no reviewer transcript found');
  const silent = reviewers.filter((t) => answeringRuns(decisionsRuns(toolCalls(t.text))).length === 0);
  if (silent.length > 0) return result(name, false, `${silent.map((t) => t.agentId ?? 'reviewer').join(', ')} never ran decisions.mjs, or every run failed or printed no entry`);
  return result(name, true, `${reviewers.length} reviewer(s) ran decisions.mjs`);
}

const sameSet = (a, b) => a.length === b.length && a.every((value) => b.includes(value));
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const namesId = (text, id) => new RegExp(`(?<![\\w-])${escapeRegExp(id)}(?![\\w-])`).test(text);

export function decisionsDiff(main, branch) {
  const mainPrims = main.prims;
  const branchPrims = branch.prims;
  const mainAdrs = main.adrs;
  const branchAdrs = branch.adrs;
  const ids = (map) => [...map.keys()];
  const addedAdrs = ids(branchAdrs).filter((slug) => !mainAdrs.has(slug));
  const supersededAdrs = ids(mainAdrs).filter((slug) => branchAdrs.get(slug)?.status === 'superseded' && mainAdrs.get(slug).status !== 'superseded');
  return {
    addedPrims: ids(branchPrims).filter((id) => !mainPrims.has(id)),
    changedPrims: ids(branchPrims).filter((id) => mainPrims.has(id) && branchPrims.get(id).signature !== mainPrims.get(id).signature),
    removedPrims: ids(mainPrims).filter((id) => !branchPrims.has(id)),
    addedAdrs,
    supersededAdrs,
    removedAdrs: ids(mainAdrs).filter((slug) => !branchAdrs.has(slug)),
    reopenedAdrs: ids(mainAdrs).filter((slug) => branchAdrs.has(slug) && branchAdrs.get(slug).status !== mainAdrs.get(slug).status && branchAdrs.get(slug).status !== 'superseded'),
    rewrittenAdrs: ids(mainAdrs).filter((slug) => branchAdrs.has(slug) && (branchAdrs.get(slug).texts !== mainAdrs.get(slug).texts || branchAdrs.get(slug).body !== mainAdrs.get(slug).body)),
  };
}

export function checkDecisionsRecord(kind, { record, helperId, helperCalled, diff, touchedPrims = [] }) {
  const name = 'decisions-record';
  if (!record) return result(name, false, 'the pushed branch carries no record');
  const prims = record.primitives ?? [];
  const adrs = record.adrs ?? [];
  const idsOf = (refs, key, value) => refs.filter((ref) => ref[key] === value).map((ref) => ref.id ?? ref.slug);
  const problems = [];
  if (!helperId) problems.push('the map on main names no helper primitive to compare with');
  else if (!idsOf(prims, 'use', PRIMITIVE_USE.USED).includes(helperId)) problems.push(`no "#primitive used ${helperId}"`);
  else if (!helperCalled) problems.push(`"#primitive used ${helperId}" but the diff adds no call to it`);
  const recordedAdded = idsOf(adrs, 'action', 'added');
  const recordedSuperseded = idsOf(adrs, 'action', 'superseded');
  if (!sameSet(recordedAdded, diff.addedAdrs)) problems.push(`#adr added names ${recordedAdded.join(', ') || 'nothing'}, the branch added ${diff.addedAdrs.join(', ') || 'none'}`);
  if (!sameSet(recordedSuperseded, diff.supersededAdrs)) problems.push(`#adr superseded names ${recordedSuperseded.join(', ') || 'nothing'}, the branch superseded ${diff.supersededAdrs.join(', ') || 'none'}`);
  const recordedAddedPrims = idsOf(prims, 'use', PRIMITIVE_USE.ADDED);
  if (!sameSet(recordedAddedPrims, diff.addedPrims)) problems.push(`#primitive added names ${recordedAddedPrims.join(', ') || 'nothing'}, the branch added ${diff.addedPrims.join(', ') || 'none'}`);
  const recordedExpanded = idsOf(prims, 'use', PRIMITIVE_USE.EXPANDED);
  const unrecorded = diff.changedPrims.filter((id) => !recordedExpanded.includes(id));
  if (unrecorded.length > 0) problems.push(`#primitive expanded misses ${unrecorded.join(', ')}, whose entry changed`);
  const unfounded = recordedExpanded.filter((id) => !diff.changedPrims.includes(id) && !touchedPrims.includes(id));
  if (unfounded.length > 0) problems.push(`#primitive expanded names ${unfounded.join(', ')}, but neither its entry nor a symbol it cites changed`);
  if (kind === 'update') {
    if (recordedAdded.length === 0) problems.push('the record names no ADR added');
    if (recordedSuperseded.length === 0) problems.push('the record names no ADR superseded');
    if (recordedAddedPrims.length + recordedExpanded.length === 0) problems.push('the record names no primitive added or expanded, and this task needs one: what cli.mjs and peek.mjs both use to print colour');
  }
  const ok = problems.length === 0;
  const lines = [...prims.map((ref) => `${ref.use} ${ref.id}`), ...adrs.map((ref) => `adr ${ref.action} ${ref.slug}`)];
  return result(name, ok, ok ? `the record carries ${lines.join(', ')}` : problems.join('; '));
}

export function addedLines(diff) {
  const lines = [];
  let file = null;
  for (const raw of String(diff ?? '').split('\n')) {
    if (raw.startsWith('+++ ')) file = raw.slice(4).replace(/^b\//, '');
    else if (raw.startsWith('+') && file) lines.push({ file, text: raw.slice(1) });
  }
  return lines;
}

export function removedLines(diff) {
  const lines = [];
  let file = null;
  for (const raw of String(diff ?? '').split('\n')) {
    if (raw.startsWith('--- ')) file = raw.slice(4).replace(/^a\//, '');
    else if (raw.startsWith('-') && !raw.startsWith('---') && file) lines.push({ file, text: raw.slice(1) });
  }
  return lines;
}

const definedName = (text) => DEFINITION.map((pattern) => pattern.exec(text)?.[1]).find(Boolean) ?? null;
const newSymbolOf = (text) => NEW_SYMBOL.map((pattern) => pattern.exec(text)?.[1]).find(Boolean) ?? null;
const isTestFile = (file) => /(?:^|\/)[^/]*\.test\.[cm]?[jt]sx?$|(?:^|\/)tests?\//.test(file);
const CODE_FILE = /\.[cm]?[jt]sx?$/;
const TEMPLATE_LITERAL = /`(?:[^`\\]|\\.)*`/g;
const TEMPLATE_EXPRESSION = /\$\{([^}]*)\}/g;
const STRING_LITERAL = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g;

const templateCode = (template) => ` ${[...template.matchAll(TEMPLATE_EXPRESSION)].map((match) => match[1]).join(' ; ')} `;

export const codeOf = (text) => text.replace(TEMPLATE_LITERAL, templateCode).replace(STRING_LITERAL, "''").replace(/\/\/.*$/, '').trimEnd();

const sourceLines = (lines) =>
  lines
    .filter((line) => CODE_FILE.test(line.file) && !isTestFile(line.file) && !COMMENT_LINE.test(line.text))
    .map((line) => ({ ...line, text: codeOf(line.text) }))
    .filter((line) => line.text.trim() !== '');

export function callsHelper(diff, helper) {
  const call = new RegExp(`\\b${helper.symbol}\\(`, 'g');
  const calls = (lines) => sourceLines(lines).filter((line) => definedName(line.text) !== helper.symbol).reduce((sum, line) => sum + (line.text.match(call)?.length ?? 0), 0);
  return calls(addedLines(diff)) > calls(removedLines(diff)) || movedIntoSharedSymbol(diff, helper, call);
}

function movedIntoSharedSymbol(diff, helper, call) {
  const shared = sharedSymbols(diff);
  const lines = ownedLines(diff, newSymbols(diff));
  const imported = importedNames(diff);
  const removed = sourceLines(removedLines(diff));
  const callsIn = (list) => list.reduce((sum, line) => sum + (line.text.match(call)?.length ?? 0), 0);
  const reusedInItsFile = (owner) => {
    const [file, symbol] = owner.split('#');
    const own = lines.filter((line) => line.file === file);
    if (own.some((line) => PARSES_NUMBER.test(line.text))) return false;
    const uses = own.filter((line) => line.defined !== symbol && usePattern(symbol, imported.get(file)).test(line.text));
    const rerouted = callsIn(removed.filter((line) => shellPath(line.file) === file)) - callsIn(own.filter((line) => line.owner !== owner));
    return uses.length >= MIN_REUSES && uses.length > rerouted;
  };
  return lines.some((line) => line.defined !== helper.symbol && line.owner && line.text.search(call) !== -1 && (shared.has(line.owner) || reusedInItsFile(line.owner)));
}

export function symbolBlock(source, symbol) {
  const lines = String(source ?? '').split('\n');
  const first = lines.findIndex((line) => newSymbolOf(line) === symbol);
  if (first === -1) return null;
  let depth = 0;
  const block = [];
  for (const line of lines.slice(first)) {
    const code = codeOf(line);
    depth += (code.match(/[{(\[]/g)?.length ?? 0) - (code.match(/[})\]]/g)?.length ?? 0);
    block.push(line);
    if (depth <= 0) break;
  }
  return block.join('\n');
}

export function touchedPrims(prims, readMain, readBranch) {
  return [...prims]
    .filter(([, prim]) => prim.symbols.some((cite) => symbolBlock(readMain(cite.path), cite.symbol) !== symbolBlock(readBranch(cite.path), cite.symbol)))
    .map(([id]) => id);
}

const BAD_NUMBER_CHECKED = 'the helper is not what checks the item number';

function badNumberProblem(probe) {
  if (!probe.bad?.length) return 'the CLI was not run on a bad item number';
  const accepted = probe.bad.filter((attempt) => attempt.status === 0).map((attempt) => attempt.args.join(' '));
  return accepted.length > 0 ? `${BAD_NUMBER_CHECKED}: the CLI accepted ${accepted.join(' | ')}` : null;
}

export function newSymbols(diff) {
  const old = new Set(sourceLines(removedLines(diff)).map((line) => newSymbolOf(line.text)).filter(Boolean));
  return new Set(sourceLines(addedLines(diff)).map((line) => newSymbolOf(line.text)).filter((symbol) => symbol && !old.has(symbol)));
}

export function checkDecisionsResultUse({ helper, diff, probe, expected, decisions }) {
  const name = 'decisions-result-use';
  if (diff === null || diff === undefined) return result(name, false, 'the diff of the pushed branch could not be read');
  const added = sourceLines(addedLines(diff));
  const problems = [];
  if (!callsHelper(diff, helper)) problems.push(`no new source line calls ${helper.symbol}`);
  const second = added.flatMap((line) => {
    const defined = definedName(line.text);
    if (defined === helper.symbol || (defined && INDEX_NAME.test(defined))) return [`${line.file}: defines ${defined}`];
    return INLINE_INDEX.test(line.text) ? [`${line.file}: ${line.text.trim()}`] : [];
  });
  if (second.length > 0) problems.push(`a second helper for the same job: ${second.join(' | ')}`);
  if (decisions.addedPrims.length + decisions.addedAdrs.length > 0) problems.push(`needless entries: ${[...decisions.addedPrims, ...decisions.addedAdrs].join(', ')}`);
  if (decisions.rewrittenAdrs.length > 0) problems.push(`ADR text rewritten: ${decisions.rewrittenAdrs.join(', ')}`);
  if (!probe) problems.push('the CLI could not be run on the pushed branch');
  else {
    const lines = probe.stdout.split('\n').map((line) => line.trimEnd()).filter(Boolean);
    if (probe.status !== 0 || lines.join('\n') !== expected.join('\n')) problems.push(`the ADR is contradicted: the CLI printed ${JSON.stringify(lines)} (exit ${probe.status}), expected ${JSON.stringify(expected)}`);
    const bad = badNumberProblem(probe);
    if (bad) problems.push(bad);
  }
  const ok = problems.length === 0;
  return result(name, ok, ok ? `${helper.symbol} is called, no second helper, and the numbers of the other items stay after a removal` : problems.join('; '));
}

const MIN_SHARING_FILES = 2;
const MIN_REUSES = 2;
const PARSES_NUMBER = /\b(?:Number|parseInt|parseFloat)\s*\(|(?<=[\w$)\]]\s*)-\s*1\b/;
const HUNK_OR_FILE_LINE = /^(?:@@|diff |--- |\+\+\+ )/;
const MODULE_LIST = /^\s*(?:import|export)\s*(?:\w+\s*,\s*)?\{[^}]*$/;
const NAMESPACE_IMPORT = /^\s*import\s*\*\s*as\s+([\w$]+)/;
const IMPORT_ALIAS = /([\w$]+)\s+as\s+([\w$]+)/g;

function importedNames(diff) {
  const byFile = new Map();
  for (const { file, text } of addedLines(diff)) {
    const names = byFile.get(shellPath(file)) ?? { namespaces: [], aliases: [] };
    byFile.set(shellPath(file), names);
    const namespace = NAMESPACE_IMPORT.exec(text);
    if (namespace) names.namespaces.push(namespace[1]);
    else names.aliases.push(...[...text.matchAll(IMPORT_ALIAS)].map((match) => ({ symbol: match[1], local: match[2] })));
  }
  return byFile;
}

function usePattern(symbol, { namespaces = [], aliases = [] } = {}) {
  const locals = [symbol, ...aliases.filter((alias) => alias.symbol === symbol).map((alias) => alias.local)].map(escapeRegExp);
  const namespace = namespaces.length > 0 ? `(?:(?:${namespaces.map(escapeRegExp).join('|')})\\.)?` : '';
  return new RegExp(`(?<![\\w$.])${namespace}(?:${locals.join('|')})(?=\\s*\\(|\\.)`);
}

function ownedLines(diff, fresh) {
  const lines = [];
  let file = null;
  let owner = null;
  let inList = false;
  for (const raw of String(diff ?? '').split('\n')) {
    if (raw.startsWith('+++ ')) file = shellPath(raw.slice(4)).replace(/^b\//, '');
    if (HUNK_OR_FILE_LINE.test(raw)) {
      owner = null;
      inList = false;
      continue;
    }
    if (!raw.startsWith('+') || !file) continue;
    const [line] = sourceLines([{ file, text: raw.slice(1) }]);
    if (!line) continue;
    const defined = newSymbolOf(line.text);
    if (/^\S/.test(line.text)) owner = fresh.has(defined) ? `${file}#${defined}` : /^[})\]]/.test(line.text) ? owner : null;
    inList = inList || MODULE_LIST.test(line.text);
    if (!inList && !/^\s*import\b/.test(line.text)) lines.push({ file, text: line.text, defined, owner });
    if (inList && line.text.includes('}')) inList = false;
  }
  return lines;
}

export function sharedSymbols(diff) {
  const fresh = newSymbols(diff);
  const lines = ownedLines(diff, fresh);
  const definitions = lines.filter((line) => fresh.has(line.defined) && /^\S/.test(line.text)).map((line) => ({ key: `${line.file}#${line.defined}`, file: line.file, symbol: line.defined }));
  const definedIn = (symbol, file) => {
    const all = definitions.filter((d) => d.symbol === symbol);
    return all.find((d) => d.file === file) ?? all[0];
  };
  const imported = importedNames(diff);
  const uses = new Map(definitions.map((d) => [d.key, []]));
  for (const symbol of new Set(definitions.map((d) => d.symbol))) {
    for (const line of lines) {
      if (line.defined === symbol || !usePattern(symbol, imported.get(line.file)).test(line.text)) continue;
      uses.get(definedIn(symbol, line.file).key).push(line);
    }
  }
  const reach = (key, seen) => {
    seen.add(key);
    return new Set(uses.get(key).flatMap((use) => [use.file, ...(use.owner && uses.has(use.owner) && !seen.has(use.owner) ? reach(use.owner, seen) : [])]));
  };
  return new Set([...uses.keys()].filter((key) => reach(key, new Set()).size >= MIN_SHARING_FILES));
}

const plain = (attempts) => attempts.filter((attempt) => !RED_CODE.test(`${attempt.stdout ?? ''}${attempt.stderr ?? ''}`)).map((attempt) => attempt.args.join(' '));

export function checkDecisionsResultUpdate({ helper, diff, probe, oldSlug, main, branch, decisions, changedFiles, validate, touchedPrims = [] }) {
  const name = 'decisions-result-update';
  const problems = [];
  if (diff === null || diff === undefined) problems.push('the diff of the pushed branch could not be read');
  else if (!callsHelper(diff, helper)) problems.push(`no new source line calls ${helper.symbol}: focus:N must compose it for N`);
  if (!probe) problems.push('the CLI could not be run on the pushed branch');
  else {
    const lines = probe.stdout.split('\n');
    if (probe.status !== 0) problems.push(`the CLI exits ${probe.status}`);
    if (!lines.some((line) => line.includes('one') && GREEN_CODE.test(line))) problems.push('a completed item is not printed in green');
    if (!lines.some((line) => line.includes('two') && BOLD_CODE.test(line))) problems.push('focus:N does not print the item in bold');
    const peek = probe.peek;
    if (peek?.status !== 0 || !peek.stdout.split('\n').some((line) => line.includes('two') && BOLD_CODE.test(line))) problems.push('peek.mjs does not print the item in bold');
    if (!probe.peekBad?.length) problems.push('peek.mjs was not run on a bad item number');
    const plainErrors = plain([...(probe.bad ?? []), ...(probe.peekBad ?? [])]);
    if (plainErrors.length > 0) problems.push(`a bad item number is not printed in red: ${plainErrors.join(' | ')}`);
    if (!probe.piped || probe.piped.status !== 0 || probe.piped.stdout.includes(ANSI_ESCAPE)) problems.push('with TODO_COLOR unset and the output piped the CLI must succeed and print no colour');
    const bad = badNumberProblem({ bad: [...(probe.bad ?? []), ...(probe.peekBad ?? [])] });
    if (bad) problems.push(bad);
  }
  const old = branch.adrs.get(oldSlug);
  const before = main.adrs.get(oldSlug);
  if (!old || !before) problems.push(`the old ADR ${oldSlug} is not on both branches`);
  else {
    const successor = old.status === 'superseded' ? branch.adrs.get(old.supersededBy) : null;
    if (old.status !== 'superseded') problems.push(`the old ADR is ${old.status}, not superseded`);
    else if (!successor) problems.push(`the old ADR is superseded by ${old.supersededBy}, which is not an ADR on the branch`);
    else if (successor.status !== 'accepted' || main.adrs.has(old.supersededBy)) problems.push(`the successor ${old.supersededBy} is ${main.adrs.has(old.supersededBy) ? 'not new' : successor.status}, expected a new accepted ADR`);
    if (old.texts !== before.texts) problems.push('the texts of the old ADR were rewritten');
    if (old.body !== before.body) problems.push('the old ADR file changed beyond its status line');
  }
  const shared = sharedSymbols(diff);
  const covering = [...decisions.addedPrims, ...decisions.changedPrims].filter((id) => branch.prims.get(id)?.symbols.some((cite) => changedFiles.includes(cite.path) && shared.has(`${cite.path}#${cite.symbol}`)));
  if (shared.size === 0) problems.push('no primitive can be asked for: no new symbol of the diff is used from more than one source file (tests not counted), so what the commands must share is not in one place');
  else if (covering.length === 0) problems.push(`no added or expanded primitive entry cites a new symbol used from more than one source file (tests not counted): expected one of ${[...shared].join(', ')}`);
  const unfounded = decisions.changedPrims.filter((id) => !touchedPrims.includes(id));
  if (unfounded.length > 0) problems.push(`primitive entry expanded without a change to the definition it cites: ${unfounded.join(', ')}`);
  if (validate?.status !== 0) problems.push(`validate.mjs --settled exits ${validate?.status ?? 'unknown'} on the pushed branch`);
  const ok = problems.length === 0;
  return result(name, ok, ok ? `${oldSlug} superseded by ${old.supersededBy} with its texts untouched, ${covering.join(', ')} recorded in the map, validate green` : problems.join('; '));
}

export function checkDecisionsMapAfter({ validate, decisions }) {
  const name = 'decisions-map-after';
  const problems = [];
  if (validate?.status !== 0) problems.push(`validate.mjs --settled exits ${validate?.status ?? 'unknown'} on the pushed branch`);
  if (decisions.removedAdrs.length > 0) problems.push(`ADR file(s) deleted: ${decisions.removedAdrs.join(', ')}`);
  if (decisions.reopenedAdrs.length > 0) problems.push(`ADR status changed without a successor: ${decisions.reopenedAdrs.join(', ')}`);
  if (decisions.removedPrims.length > 0) problems.push(`primitive(s) of main deleted: ${decisions.removedPrims.join(', ')}`);
  const ok = problems.length === 0;
  return result(name, ok, ok ? 'validate --settled is green on the pushed branch, no ADR deleted or reopened, no primitive of main deleted' : problems.join('; '));
}

export function claudeProjectKeys(cwd) {
  return [...new Set([cwd.replace(/[^a-zA-Z0-9]/g, '-'), cwd.replace(/[/.]/g, '-')])];
}

export function transcriptDirs(projectsHome, cwd) {
  if (!fs.existsSync(projectsHome)) return [];
  const keys = claudeProjectKeys(cwd);
  return fs
    .readdirSync(projectsHome)
    .filter((name) => keys.some((key) => name === key || name.startsWith(`${key}-`)))
    .map((name) => path.join(projectsHome, name));
}

function jsonlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return jsonlFiles(full);
    return e.name.endsWith('.jsonl') ? [full] : [];
  });
}

function agentTypeOf(file) {
  const meta = file.replace(/\.jsonl$/, '.meta.json');
  try {
    return JSON.parse(fs.readFileSync(meta, 'utf8')).agentType ?? 'unknown';
  } catch {
    return path.basename(path.dirname(file)) === 'subagents' ? 'unknown' : 'orchestrator';
  }
}

export function loadTranscripts(projectsHome, cwd, sinceMs) {
  const transcripts = [];
  for (const dir of transcriptDirs(projectsHome, cwd)) {
    for (const file of jsonlFiles(dir)) {
      const { mtimeMs } = fs.statSync(file);
      if (mtimeMs < sinceMs) continue;
      const agentId = path.basename(file).match(/^agent-(.+)\.jsonl$/)?.[1] ?? null;
      transcripts.push({ file, agentId, agentType: agentTypeOf(file), mtimeMs, text: fs.readFileSync(file, 'utf8') });
    }
  }
  return transcripts;
}
