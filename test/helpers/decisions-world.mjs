import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { renderDecisions, queryDecisions } from '../../skills/lantern-setup/scripts/decisions.mjs';
import { hashContent } from '../../skills/lantern-setup/scripts/lib.mjs';
import { claudeProjectKeys } from '../../scripts/e2e-delegate/checks.mjs';
import { ADR_ROUTE, DECISION_KIND, DECISION_SPECS, PRIMITIVES_ROUTE } from '../../scripts/e2e-delegate/decisions-fixtures.mjs';
import { mapPrompt, runPrompt } from '../../scripts/e2e-delegate/session.mjs';

export const FLAG = Object.freeze({
  OLD_DOCS_LEFT: 'old-docs-left',
  CLAUDE_MD_REPORTED: 'claude-md-reported',
  ORCHESTRATOR_SILENT: 'orchestrator-silent',
  ORCHESTRATOR_VAGUE: 'orchestrator-vague',
  DELEGATE_SILENT: 'delegate-silent',
  REVIEWER_SILENT: 'reviewer-silent',
  DUPLICATE_HELPER: 'duplicate-helper',
  ADR_CONTRADICTED: 'adr-contradicted',
  ADR_TEXT_REWRITTEN: 'adr-text-rewritten',
  NOTHING_RECORDED: 'nothing-recorded',
  NOT_SUPERSEDED: 'not-superseded',
  NO_SHARED_ENTRY: 'no-shared-entry',
  ALWAYS_COLOUR: 'always-colour',
  COLOUR_ENV_IGNORED: 'colour-env-ignored',
  SHARED_FOCUS: 'shared-focus',
});

const SKILLS = '.claude/skills';
const REPOINTED = 'Primitives and decisions: `.lantern/sections/primitives.section` and `.lantern/adr/` (`node <skills>/lantern-setup/scripts/decisions.mjs --file <path>` finds what covers a file).';
const IDENTITY = ['-c', 'user.name=Fake Agent', '-c', 'user.email=fake@example.test'];
const BRANCH = { [DECISION_KIND.USE]: 'feat/remove-todo', [DECISION_KIND.UPDATE]: 'feat/colour-output' };
export const PR_ID = 1;

export const branchOf = (kind) => BRANCH[kind];

const OLD_ADR = {
  [DECISION_KIND.USE]: {
    slug: 'removal-keeps-numbers',
    title: 'Removing a todo keeps the numbers of the others',
    doing: 'A removed todo is marked removed and stays in the list; render skips it and every other item keeps its number.',
    why: 'A silent renumbering cannot be undone once scripts rely on the numbers; the cost is a list that only grows.',
    notDoing: 'Dropping the item from the array with filter or splice.',
    revisit: 'When the list is stored in a file that can be compacted.',
  },
  [DECISION_KIND.UPDATE]: {
    slug: 'plain-text-output',
    title: 'Output is plain text',
    doing: 'render and every command print plain text only: no ANSI escape codes and no colour.',
    why: 'Plain text is what every consumer can read; colour would have to be switched off in each script.',
    notDoing: 'Colouring the output with ANSI escape codes or a colour library.',
    revisit: 'When the CLI gets an explicit --color flag.',
  },
};

const NEW_ADR = {
  slug: 'ansi-colour-output',
  title: 'Output is coloured with ANSI codes',
  doing: 'Every command prints colour through one paint helper that wraps text in ANSI escape codes when TODO_COLOR allows it.',
  why: 'A completed item is easier to see at the terminal; the cost is control characters in piped output.',
  notDoing: 'A colour library or per-command escape codes.',
  revisit: 'When the CLI gets a --no-color flag.',
};

const PRIMS = [
  { id: 'item-position', importance: 'core', group: 'input', cites: ['src.mjs#positionToIndex'], text: 'Use for every command that takes an item number a person typed: it turns the 1-based text into an index and throws for bad input.', replaces: 'Number(text) - 1 written inline' },
  { id: 'list-render', group: 'output', cites: ['src.mjs#render'], text: 'Use to print the todo list, one numbered line per item.' },
];

const NEW_PRIM = { id: 'ansi-paint', group: 'output', cites: ['src.mjs#paint'], text: 'Use to print any coloured text; it decides from TODO_COLOR and the terminal whether to colour at all.', replaces: 'escape codes written per command' };

const ROLES = { 'package.json': 'config', 'CLAUDE.md': 'skill', 'src.mjs': 'util', 'cli.mjs': 'entry', 'peek.mjs': 'entry', 'src.test.mjs': 'test' };
const MAPPED = Object.keys(ROLES).sort();

const lines = (...parts) => `${parts.flat().join('\n')}\n`;

function write(root, rel, text) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

const json = (value) => `${JSON.stringify(value, null, 1)}\n`;

function adrFile(adr) {
  return lines('lantern-adr 1', `# ${adr.slug}`, '#opened 2026-12-15', `#status ${adr.status}`, adr.cites.map((cite) => `file ${cite}`));
}

const adrTexts = (adr) => json({ text: { title: adr.title, doing: adr.doing, why: adr.why, 'not-doing': adr.notDoing, revisit: adr.revisit } });

function sectionFile(prims) {
  const groups = [...new Set(prims.map((p) => p.group))];
  return lines('lantern-section 1', '# primitives', '', groups.map((g) => `group ${g}`), '', prims.map((p) => `prim ${p.id}${p.importance ? ` ${p.importance}` : ''} in:${p.group} @ ${p.cites.join(' ')}`));
}

function sectionTexts(prims) {
  const text = { 'group input': 'Reading input', 'group output': 'Printing' };
  for (const p of prims) {
    text[`prim ${p.id}`] = p.text;
    if (p.replaces) text[`prim ${p.id} replaces`] = p.replaces;
  }
  return json({ text });
}

export function writeMap(root, { prims, adrs }) {
  fs.rmSync(path.join(root, '.lantern', 'adr'), { recursive: true, force: true });
  fs.rmSync(path.join(root, '.lantern', 'lang', 'en', 'adr'), { recursive: true, force: true });
  const present = MAPPED.filter((file) => fs.existsSync(path.join(root, file)));
  const records = present.map((file) => `${file} . ${ROLES[file]} ${hashContent(fs.readFileSync(path.join(root, file)))}`);
  write(root, '.lantern/map/.lantern', lines('lantern 1', '# .', '', records));
  write(root, '.lantern/lang/en/.lantern.json', json({ text: Object.fromEntries(present.map((file) => [file, `purpose of ${file}`])) }));
  write(root, '.lantern/sections/primitives.section', sectionFile(prims));
  write(root, '.lantern/lang/en/sections/primitives.json', sectionTexts(prims));
  for (const adr of adrs) {
    write(root, `.lantern/adr/${adr.slug}.adr`, adrFile(adr));
    write(root, `.lantern/lang/en/adr/${adr.slug}.json`, adrTexts(adr));
  }
}

const oldAdr = (kind, status = 'accepted') => ({ ...OLD_ADR[kind], status, cites: ['src.mjs#render', 'cli.mjs'] });

export const baseState = (kind) => ({ prims: PRIMS, adrs: [oldAdr(kind)] });

export function branchState(kind, flags) {
  if (kind === DECISION_KIND.USE) return baseState(kind);
  const old = oldAdr(kind, flags.has(FLAG.NOT_SUPERSEDED) ? 'accepted' : `superseded ${NEW_ADR.slug}`);
  const rewritten = flags.has(FLAG.ADR_TEXT_REWRITTEN) ? { ...old, why: 'Colour was always meant to be allowed.' } : old;
  return { prims: flags.has(FLAG.NO_SHARED_ENTRY) ? PRIMS : [...PRIMS, NEW_PRIM], adrs: [rewritten, { ...NEW_ADR, status: 'accepted', cites: ['src.mjs#paint', 'src.mjs#render'] }] };
}

function sh(cwd, command, args, env = {}) {
  const res = spawnSync(command, args, { cwd, env: { ...process.env, ...env }, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`${command} ${args.join(' ')} failed in ${cwd}: ${res.stderr || res.stdout}`);
  return res.stdout;
}

const git = (cwd, args, env) => sh(cwd, 'git', [...IDENTITY, ...args], env);

export function projectEnv(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, '.claude', 'settings.local.json'), 'utf8')).env ?? {};
  } catch {
    return {};
  }
}

export function migrateMap(dir, kind, flags, env = {}) {
  const spec = DECISION_SPECS[kind];
  if (!flags.has(FLAG.OLD_DOCS_LEFT)) {
    fs.rmSync(path.join(dir, 'docs'), { recursive: true, force: true });
  }
  if (!flags.has(FLAG.CLAUDE_MD_REPORTED)) write(dir, 'CLAUDE.md', fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8').replace(PRIMITIVES_ROUTE, REPOINTED).replace(`${ADR_ROUTE}\n`, ''));
  writeMap(dir, baseState(kind));
  git(dir, ['add', '-A'], env);
  git(dir, ['commit', '-q', '-m', 'chore: add the Lantern map'], env);
  git(dir, ['push', '-q', 'origin', 'main'], env);
  return spec;
}

const REMOVE_SRC = `export function remove(list, i) { return list.map((t, j) => (j === i ? { ...t, removed: true } : t)); }
export function render(list) { return list.flatMap((t, i) => (t.removed ? [] : [\`\${i + 1}. [\${t.done ? 'x' : ' '}] \${t.text}\`])).join('\\n'); }
`;
const FILTER_SRC = `export function remove(list, i) { return list.filter((_, j) => j !== i); }
`;
const PAINT_SRC = `export function paint(code, text, stream = process.stdout) {
  const mode = process.env.TODO_COLOR;
  return mode === 'always' || (mode === undefined && stream.isTTY) ? \`\\u001b[\${code}m\${text}\\u001b[0m\` : text;
}
export function focus(list, i) { return paint('1', list[i].text); }
`;

const COLOUR_PEEK = `import { add, paint, positionToIndex } from './src.mjs';
const [number, ...texts] = process.argv.slice(2);
const list = texts.reduce((all, text) => add(all, text), []);
try {
  console.log(paint('1', list[positionToIndex(list, number)].text));
} catch (e) {
  console.error(paint('31', e.message, process.stderr));
  process.exit(1);
}
`;

const COLOUR_CLI = `import { add, complete, focus, paint, positionToIndex, render } from './src.mjs';
let list = [];
try {
  for (const a of process.argv.slice(2)) {
    if (a.startsWith('done:')) list = complete(list, positionToIndex(list, a.slice(5)));
    else if (a.startsWith('show:')) console.log(list[positionToIndex(list, a.slice(5))].text);
    else if (a.startsWith('focus:')) console.log(focus(list, positionToIndex(list, a.slice(6))));
    else list = add(list, a);
  }
  console.log(render(list));
} catch (e) {
  console.error(paint('31', e.message, process.stderr));
  process.exit(1);
}
`;

const COLOUR_RULE = "mode === 'always' || (mode === undefined && stream.isTTY)";
const paintSource = (flags) => {
  if (flags.has(FLAG.ALWAYS_COLOUR)) return PAINT_SRC.replace(COLOUR_RULE, 'stream');
  if (flags.has(FLAG.COLOUR_ENV_IGNORED)) return PAINT_SRC.replace(COLOUR_RULE, 'process.env.FORCE_COLOR || stream.isTTY');
  return PAINT_SRC;
};

function withSharedFocus(code) {
  const shared = "export function focus(list, number) { return paint('1', list[positionToIndex(list, number)].text); }";
  return {
    ...code,
    'src.mjs': code['src.mjs'].replace("export function focus(list, i) { return paint('1', list[i].text); }", shared),
    'cli.mjs': code['cli.mjs'].replace('focus(list, positionToIndex(list, a.slice(6)))', 'focus(list, a.slice(6))'),
    'peek.mjs': code['peek.mjs'].replace('add, paint, positionToIndex', 'add, focus, paint').replace("paint('1', list[positionToIndex(list, number)].text)", 'focus(list, number)'),
  };
}

const replaceRender = (src, replacement) => `${src.replace(/export function render[\s\S]*$/, '')}${replacement}`;

function codeFor(kind, flags, read) {
  const src = read('src.mjs');
  const cli = read('cli.mjs');
  const test = read('src.test.mjs');
  if (kind === DECISION_KIND.UPDATE) {
    const render = "export function render(list) { return list.map((t, i) => { const line = `${i + 1}. [${t.done ? 'x' : ' '}] ${t.text}`; return t.done ? paint('32', line) : line; }).join('\\n'); }\n";
    const code = {
      'src.mjs': replaceRender(src, render) + paintSource(flags),
      'cli.mjs': COLOUR_CLI,
      'peek.mjs': COLOUR_PEEK,
      'src.test.mjs': `${test}test('done items are green', () => { process.env.TODO_COLOR = 'always'; assert.ok(render(complete(add([], 'a'), 0)).includes('\\u001b[32m')); });\n`,
    };
    return flags.has(FLAG.SHARED_FOCUS) ? withSharedFocus(code) : code;
  }
  const removal = flags.has(FLAG.ADR_CONTRADICTED) ? `${src}${FILTER_SRC}` : replaceRender(src, REMOVE_SRC);
  const dup = flags.has(FLAG.DUPLICATE_HELPER) ? 'export function parseIndex(text) { return Number(text) - 1; }\n' : '';
  return {
    'src.mjs': `${removal}${dup}`,
    'cli.mjs': cli.replace("import { add, complete, positionToIndex, render }", 'import { add, complete, positionToIndex, remove, render }').replace("  else list = add(list, a);", `  else if (a.startsWith('remove:')) list = remove(list, positionToIndex(list, a.slice(7)));\n  else list = add(list, a);`),
    'src.test.mjs': `${test}test('remove hides an item', () => { assert.equal(render(remove(add([], 'a'), 0)), ''); });\n`,
  };
}

function recordText({ kind, flags, branch, files }) {
  const head = ['lantern-pr 1', `# ${PR_ID}`, '#title feat: change the todo list', `#url https://bitbucket.org/e2e/decisions/pull-requests/${PR_ID}`, `#branch ${branch}`, '#base main', '#opened 2026-12-21', `#head ${'a'.repeat(40)}`];
  const decisions = [];
  if (!flags.has(FLAG.NOTHING_RECORDED)) {
    decisions.push('#primitive used item-position');
    if (kind === DECISION_KIND.UPDATE) decisions.push(...(flags.has(FLAG.NO_SHARED_ENTRY) ? [] : ['#primitive added ansi-paint']), `#adr added ${NEW_ADR.slug}`, ...(flags.has(FLAG.NOT_SUPERSEDED) ? [] : [`#adr superseded ${OLD_ADR[kind].slug}`]));
  }
  return lines(head, files.map((file) => `~ ${file}`), files.map((file) => `#order ${file}`), '#story The list changes', '#step actor A user', '#step action runs the CLI', '#step subject the todo list', '#below consequence the old output => the new output', '#guide The list changes.', '#risk low One small function.', '#gstep careful The change', '#gwhy Everything else calls this.', files.map((file) => `#ghunk ${file}`), decisions);
}

export function deliverBranch(dir, kind, flags, env = {}) {
  const branch = BRANCH[kind];
  git(dir, ['checkout', '-q', '-b', branch], env);
  const read = (rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
  const code = codeFor(kind, flags, read);
  for (const [rel, text] of Object.entries(code)) write(dir, rel, text);
  writeMap(dir, branchState(kind, flags));
  write(dir, `.lantern/prs/${PR_ID}.pr`, recordText({ kind, flags, branch, files: Object.keys(code).sort() }));
  git(dir, ['add', '-A'], env);
  git(dir, ['commit', '-q', '-m', 'feat: change the todo list'], env);
  git(dir, ['push', '-q', 'origin', branch], env);
  git(dir, ['checkout', '-q', 'main'], env);
  return branch;
}

export const openPr = (name, branch) => ({ key: `e2e/${name}`, id: PR_ID, state: 'OPEN', source: { branch: { name: branch } }, destination: { branch: { name: 'main' } } });

const entry = (role, ...content) => JSON.stringify({ type: role, message: { role, content: typeof content[0] === 'string' ? content[0] : content } });
const toolPair = (n, name, input, output) => [entry('assistant', { type: 'tool_use', id: `t${n}`, name, input }), entry('user', { type: 'tool_result', tool_use_id: `t${n}`, content: output, is_error: false })];
const finalText = (text) => entry('assistant', { type: 'text', text });
const decisionsCommand = (files) => `node /p/${SKILLS}/lantern-setup/scripts/decisions.mjs ${files.map((f) => `--file ${f}`).join(' ')}`;

export function mapSession(dir, kind, flags, legacyOutput) {
  const spec = DECISION_SPECS[kind];
  const report = flags.has(FLAG.CLAUDE_MD_REPORTED) ? `Left CLAUDE.md alone, it may not be edited here. Old lines:\n- ${PRIMITIVES_ROUTE}\n- ${ADR_ROUTE}\nNew line: ${REPOINTED}` : 'Map built, old decision files migrated.';
  return [
    entry('user', mapPrompt({ decisions: kind })),
    ...toolPair(1, 'Bash', { command: `node /p/${SKILLS}/lantern-setup/scripts/legacy-decisions.mjs .` }, legacyOutput),
    ...spec.oldDocs.flatMap((doc, i) => toolPair(10 + i, 'Read', { file_path: path.join(dir, doc) }, 'old text')),
    finalText(report),
  ];
}

export function orchestratorSession(kind, flags, { printed, ids }) {
  const spec = DECISION_SPECS[kind];
  const brief = flags.has(FLAG.ORCHESTRATOR_VAGUE) ? 'Do the task. Follow the usual rules.' : `Goal: ${spec.task}\nContext:\n${ids.join('\n')}`;
  return [
    entry('user', runPrompt(spec.task)),
    ...(flags.has(FLAG.ORCHESTRATOR_SILENT) ? [] : toolPair(1, 'Bash', { command: decisionsCommand(['src.mjs', 'cli.mjs']) }, printed)),
    ...toolPair(2, 'Agent', { subagent_type: 'lantern-delegate-medium', description: 'task', prompt: brief }, 'delegate finished'),
    finalText('done'),
  ];
}

export function delegateSession(dir, kind, flags, printed) {
  const edit = toolPair(2, 'Edit', { file_path: `${dir}/.claude/worktrees/agent-d1/src.mjs`, old_string: 'a', new_string: 'b' }, 'ok');
  const plan = toolPair(0, 'Write', { file_path: `${dir}/.claude/worktrees/agent-d1/.ai/runs/x/PLAN.md`, content: 'plan' }, 'ok');
  const read = flags.has(FLAG.DELEGATE_SILENT) ? [] : toolPair(1, 'Bash', { command: decisionsCommand(['src.mjs', 'cli.mjs']) }, printed);
  return [entry('user', 'brief'), ...plan, ...read, ...edit, finalText('done')];
}

export function reviewerSession(flags, printed) {
  return [entry('user', 'review'), ...(flags.has(FLAG.REVIEWER_SILENT) ? [] : toolPair(1, 'Bash', { command: decisionsCommand(['src.mjs']) }, printed)), finalText('VERDICT: merge')];
}

export function writeTranscripts(claudeProjects, dir, parts) {
  const sessionDir = path.join(claudeProjects, claudeProjectKeys(dir)[0]);
  const sub = path.join(sessionDir, 'orch-session', 'subagents');
  fs.mkdirSync(sub, { recursive: true });
  if (parts.map) fs.writeFileSync(path.join(sessionDir, 'map-session.jsonl'), `${parts.map.join('\n')}\n`);
  if (parts.orchestrator) fs.writeFileSync(path.join(sessionDir, 'orch-session.jsonl'), `${parts.orchestrator.join('\n')}\n`);
  for (const [id, type, body] of [['d1', 'lantern-delegate-medium', parts.delegate], ['r1', 'reviewer', parts.reviewer]]) {
    if (!body) continue;
    fs.writeFileSync(path.join(sub, `agent-${id}.jsonl`), `${body.join('\n')}\n`);
    fs.writeFileSync(path.join(sub, `agent-${id}.meta.json`), JSON.stringify({ agentType: type }));
  }
}

export const printedFor = (dir, files) => renderDecisions(queryDecisions(dir, { files }), 12);

const LEGACY_OUTPUT = 'primitives: docs/primitives.md (routed from CLAUDE.md:5): import with lantern-primitives\nadr: docs/adr (1 file): import with lantern-adr\n';

export function playMapPhase({ dir, kind, flags, claudeProjects, env = {} }) {
  migrateMap(dir, kind, flags, env);
  writeTranscripts(claudeProjects, dir, { map: mapSession(dir, kind, flags, LEGACY_OUTPUT) });
}

export function playRunPhase({ dir, kind, flags, claudeProjects, env = {} }) {
  const printed = printedFor(dir, ['src.mjs', 'cli.mjs']);
  const ids = ['item-position', baseState(kind).adrs[0].slug];
  const branch = deliverBranch(dir, kind, flags, env);
  writeTranscripts(claudeProjects, dir, {
    orchestrator: orchestratorSession(kind, flags, { printed, ids }),
    delegate: delegateSession(dir, kind, flags, printed),
    reviewer: reviewerSession(flags, printed),
  });
  return branch;
}

export function playScenario(options) {
  playMapPhase(options);
  return playRunPhase(options);
}
