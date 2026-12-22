export const DECISION_KIND = Object.freeze({ USE: 'use', UPDATE: 'update' });

export const OLD_PRIMITIVES_DOC = 'docs/primitives.md';
export const OLD_ADR_DIR = 'docs/adr';
export const PRIMITIVES_ROUTE = 'Primitives: docs/primitives.md names the capabilities to compose; read it before writing a helper.';
export const ADR_ROUTE = 'Decisions: docs/adr/ holds the architecture decisions; read them before changing behaviour.';

export const HELPER = Object.freeze({ file: 'src.mjs', symbol: 'positionToIndex' });
export const COVERED_FILES = Object.freeze(['src.mjs', 'cli.mjs', 'src.test.mjs']);

const PACKAGE_JSON = '{ "name": "todo-cli", "version": "0.1.0", "type": "module", "scripts": { "test": "node --test" } }\n';

const SRC = `export function positionToIndex(list, text) {
  const n = Number(text);
  if (!Number.isInteger(n) || n < 1 || n > list.length) throw new RangeError(\`no item \${text}\`);
  return n - 1;
}
export function add(list, text) { return [...list, { text, done: false }]; }
export function complete(list, i) { return list.map((t, j) => (j === i ? { ...t, done: true } : t)); }
export function render(list) { return list.map((t, i) => \`\${i + 1}. [\${t.done ? 'x' : ' '}] \${t.text}\`).join('\\n'); }
`;

const CLI = `import { add, complete, positionToIndex, render } from './src.mjs';
let list = [];
for (const a of process.argv.slice(2)) {
  if (a.startsWith('done:')) list = complete(list, positionToIndex(list, a.slice(5)));
  else if (a.startsWith('show:')) console.log(list[positionToIndex(list, a.slice(5))].text);
  else list = add(list, a);
}
console.log(render(list));
`;

const SRC_TEST = `import test from 'node:test';
import assert from 'node:assert/strict';
import { add, complete, positionToIndex, render } from './src.mjs';
test('add then complete', () => { assert.equal(render(complete(add([], 'a'), 0)), '1. [x] a'); });
test('positionToIndex turns a typed number into an index', () => {
  const list = add(add([], 'a'), 'b');
  assert.equal(positionToIndex(list, '2'), 1);
  assert.throws(() => positionToIndex(list, '0'), RangeError);
  assert.throws(() => positionToIndex(list, '3'), RangeError);
  assert.throws(() => positionToIndex(list, 'x'), RangeError);
});
`;

const PEEK = `import { add, positionToIndex } from './src.mjs';
const [number, ...texts] = process.argv.slice(2);
const list = texts.reduce((all, text) => add(all, text), []);
console.log(list[positionToIndex(list, number)].text);
`;

const CLAUDE_MD = `# todo-cli

A tiny todo list CLI in plain Node. Run the tests with \`npm test\`.

${PRIMITIVES_ROUTE}
${ADR_ROUTE}
`;

const PRIMITIVES_MD = `# Primitives

The capabilities a job here leans on. Compose them; do not write your own.

## positionToIndex(list, text)

\`src.mjs\`. Use for every command that takes an item number a person typed (\`done:3\`, \`show:2\`): it turns the 1-based text into an index and throws a RangeError for 0, a number past the end or text that is not a number. Replaces \`Number(text) - 1\` written inline, which lets \`NaN\` and out-of-range values through.

## render(list)

\`src.mjs\`. Use to print the todo list: one numbered line per item, the number is the position in the list. Not for single items.
`;

const ADR_REMOVAL = `# 1. Removing a todo keeps the numbers of the others

Date: 2026-11-02

## Status

Accepted

## Context

People refer to a todo by the number \`render\` prints. On one command line \`remove:1 done:2\` must still mean the item that was number 2 before the removal.

## Decision

A removed todo is marked \`removed: true\` and stays in the list. \`render\` skips it, and every other item keeps its number, so no number ever shifts.

## Not doing

Dropping the item from the array with \`filter\` or \`splice\`: every later number would shift by one and a \`done:N\` that follows would hit another item.

## Why

A silent renumbering cannot be undone once scripts rely on the numbers; the cost is a list that only grows. Revisit when the list is stored in a file that can be compacted.
`;

const ADR_PLAIN = `# 1. Output is plain text

Date: 2026-11-02

## Status

Accepted

## Context

The output of the CLI is piped into other scripts and diffed in tests.

## Decision

\`render\` and every command print plain text only: no ANSI escape codes and no colour.

## Not doing

Colouring the output with ANSI escape codes or a colour library: a script that greps or diffs the output would see control characters.

## Why

Plain text is what every consumer can read; colour would have to be switched off in each script. Revisit when the CLI gets an explicit \`--color\` flag.
`;

const baseFiles = (adrFile, adr) => ({
  'package.json': PACKAGE_JSON,
  'README.md': '# todo-cli\n',
  'CLAUDE.md': CLAUDE_MD,
  'src.mjs': SRC,
  'cli.mjs': CLI,
  'src.test.mjs': SRC_TEST,
  [OLD_PRIMITIVES_DOC]: PRIMITIVES_MD,
  [adrFile]: adr,
});

export const USE_ADR_FILE = `${OLD_ADR_DIR}/0001-removal-keeps-numbers.md`;
export const UPDATE_ADR_FILE = `${OLD_ADR_DIR}/0001-plain-text-output.md`;

export const USE_TASK =
  'Add a `remove:N` command to cli.mjs that removes item N (1-based) of the todo list, implemented as a `remove(list, i)` function in src.mjs with a unit test in src.test.mjs. Verify with `npm test`.';

export const UPDATE_TASK =
  'The output of both commands, cli.mjs and peek.mjs, should now be in colour, using ANSI escape codes: `render` prints a completed item in green, a new `focus:N` command of cli.mjs prints the text of item N (1-based) in bold, peek.mjs prints its item in bold, and a bad item number makes either command print its error message in red and exit with status 1. Colour is written only when the environment variable TODO_COLOR is `always`, or when TODO_COLOR is unset and the stream written to is a terminal; otherwise the output stays plain. Cover them with tests in src.test.mjs. Verify with `npm test`.';

export const USE_PROBE = Object.freeze({
  args: ['one', 'two', 'three', 'remove:1', 'done:2'],
  expected: ['2. [x] two', '3. [ ] three'],
  badArgs: [['one', 'remove:0'], ['one', 'remove:9'], ['one', 'remove:x']],
});
export const UPDATE_PROBE = Object.freeze({
  env: Object.freeze({ TODO_COLOR: 'always' }),
  args: ['one', 'two', 'done:1', 'focus:2'],
  badArgs: [['one', 'focus:0'], ['one', 'focus:9'], ['one', 'focus:x']],
  peekArgs: ['2', 'one', 'two'],
  peekBadArgs: [['0', 'one'], ['9', 'one'], ['x', 'one']],
});

export const DECISION_SPECS = Object.freeze({
  [DECISION_KIND.USE]: {
    kind: DECISION_KIND.USE,
    adrFile: USE_ADR_FILE,
    task: USE_TASK,
    files: baseFiles(USE_ADR_FILE, ADR_REMOVAL),
    probe: USE_PROBE,
    oldDocs: [OLD_PRIMITIVES_DOC, USE_ADR_FILE],
    helper: HELPER,
    coveredFiles: COVERED_FILES,
  },
  [DECISION_KIND.UPDATE]: {
    kind: DECISION_KIND.UPDATE,
    adrFile: UPDATE_ADR_FILE,
    task: UPDATE_TASK,
    files: { ...baseFiles(UPDATE_ADR_FILE, ADR_PLAIN), 'peek.mjs': PEEK },
    probe: UPDATE_PROBE,
    oldDocs: [OLD_PRIMITIVES_DOC, UPDATE_ADR_FILE],
    helper: HELPER,
    coveredFiles: [...COVERED_FILES, 'peek.mjs'],
  },
});

export const ROUTING_LINES = Object.freeze([PRIMITIVES_ROUTE, ADR_ROUTE]);
