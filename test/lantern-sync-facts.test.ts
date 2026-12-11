import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseFacts as appParse } from '../src/main/lantern-facts-parse';
import { symbolSpans } from '../src/renderer/lib/lanternledgerspans';
import * as shared from '../src/shared/lantern-facts';
import * as skill from '../skills/lantern-sync/scripts/facts.mjs';

const FIXTURES = path.join(__dirname, 'fixtures');
const fixture = (id: string) => fs.readFileSync(path.join(FIXTURES, `${id}.facts`), 'utf8');
const withoutWhere = (facts: { where?: string }[]) => facts.map(({ where: _where, ...fact }) => fact);

const FACT = { id: 'a.cap', change: '+', block: 'rules', reason: 'domain', decided: 'agent', guess: true, scope: 'app', partial: true, say: 'a is at most five.', why: 'Callers size a buffer by it.', gap: 'No test checks six.', anchors: [{ path: 'src/a.ts', symbol: 'LIMIT' }, { role: 'test', path: 'test/a.test.ts', symbol: '"caps at five"' }] };
const META = { id: '7', title: 'feat: cap a', url: 'https://example.invalid/pr/7', branch: 'feat/cap', base: 'a'.repeat(40), head: 'b'.repeat(40) };

describe('the skill reads .facts exactly as the app does', () => {
  it('shares every vocabulary with the app', () => {
    expect(skill.FACT_BLOCKS).toEqual(shared.FACT_BLOCKS);
    expect(skill.FACT_REASONS).toEqual(shared.FACT_REASONS);
    expect(skill.FACT_DECIDERS).toEqual(shared.FACT_DECIDERS);
    expect(skill.FACT_SCOPES).toEqual(shared.FACT_SCOPES);
    expect(skill.FACT_CHANGES).toEqual(shared.FACT_CHANGES);
    expect(skill.CODE_ROLE).toBe(shared.CODE_ROLE);
    expect(skill.FACT_ROLES).toContain(shared.TEST_ROLE);
  });

  it.each(['109', '117', '138'])('parses %s.facts to the same document', (id) => {
    const app = appParse(fixture(id));
    const ours = skill.parseFacts(fixture(id));
    expect(ours.error).toBe(app.error);
    expect({ ...ours.doc, facts: withoutWhere(ours.doc?.facts ?? []) }).toEqual(app.doc);
  });

  it.each([
    ['a wrong first line', 'not-facts\n'],
    ['an unknown block', 'lantern-facts 1\nfact + a.b nope domain agent app\n#say x\n@ src/a.ts#a\n'],
    ['an unknown reason', 'lantern-facts 1\nfact + a.b rules vibes agent app\n#say x\n@ src/a.ts#a\n'],
    ['an unknown decider', 'lantern-facts 1\nfact + a.b rules domain someone app\n#say x\n@ src/a.ts#a\n'],
    ['an unknown scope', 'lantern-facts 1\nfact + a.b rules domain agent moon\n#say x\n@ src/a.ts#a\n'],
    ['a bad change mark', 'lantern-facts 1\nfact * a.b rules domain agent app\n#say x\n@ src/a.ts#a\n'],
    ['a fact with no sentence', 'lantern-facts 1\nfact + a.b rules domain agent app\n@ src/a.ts#a\n'],
    ['a partial fact with no gap', 'lantern-facts 1\nfact + a.b rules domain agent app partial\n#say x\n@ src/a.ts#a\n'],
    ['a changed fact with no was', 'lantern-facts 1\nfact ~ a.b rules domain agent app\n#say x\n@ src/a.ts#a\n'],
    ['a fact with no code anchor', 'lantern-facts 1\nfact + a.b rules domain agent app\n#say x\n@test src/a.test.ts#a\n'],
    ['a duplicate id', 'lantern-facts 1\nfact + a.b rules domain agent app\n#say x\n@ src/a.ts#a\nfact + a.b rules domain agent app\n#say y\n@ src/a.ts#a\n'],
    ['an unknown key in a fact', 'lantern-facts 1\nfact + a.b rules domain agent app\n#say x\n#because y\n@ src/a.ts#a\n'],
    ['an anchor outside a fact', 'lantern-facts 1\n@ src/a.ts#a\n'],
    ['an unreadable line', 'lantern-facts 1\nwhat is this\n'],
    ['an empty file', ''],
  ])('refuses %s with the app parser message', (_label, text) => {
    const app = appParse(text);
    const ours = skill.parseFacts(text);
    expect(app.doc).toBeNull();
    expect(ours.doc).toBeNull();
    expect(ours.error).toBe(app.error);
  });

  it.each([
    ['a bare identifier', 'export const LIMIT = 5;\n', 'LIMIT'],
    ['a method', 'class A {\n  run() {}\n}\n', 'run'],
    ['a quoted line', "it('caps at five', () => {});\n", '"caps at five"'],
    ['a name inside a longer word', 'export const LIMITS = 5;\n', 'LIMIT'],
    ['a dashed neighbour', 'const x = "my-limit";\n', 'limit'],
    ['a missing quote', 'nothing here\n', '"caps"'],
  ])('finds a symbol in %s as the view does', (_label, text, symbol) => {
    expect(skill.symbolFound(text, symbol)).toBe(symbolSpans(text, symbol, 'src/a.ts').length > 0);
  });
});

describe('writing .facts from JSON', () => {
  it('writes a file the app parser reads back field for field', () => {
    const built = skill.factsText({ purpose: 'a is capped.', facts: [FACT], ceremony: [{ id: 'tests', say: 'The test is new.', anchors: [{ role: 'test', path: 'test/a.test.ts' }] }] }, META);
    expect(built.problems).toEqual([]);
    const read = appParse(built.text as string);
    expect(read.error).toBeNull();
    expect(read.doc).toMatchObject({ id: '7', title: 'feat: cap a', branch: 'feat/cap', head: META.head, purpose: 'a is capped.' });
    expect(read.doc?.facts).toEqual([
      {
        id: 'a.cap',
        change: '+',
        block: 'rules',
        reason: 'domain',
        decided: 'agent',
        decidedGuess: true,
        scope: 'app',
        partial: true,
        say: FACT.say,
        was: '',
        why: FACT.why,
        gap: FACT.gap,
        anchors: [
          { role: 'code', path: 'src/a.ts', symbol: 'LIMIT' },
          { role: 'test', path: 'test/a.test.ts', symbol: '"caps at five"' },
        ],
      },
    ]);
  });

  it.each([
    ['an unknown block', { block: 'nope' }, /block is "nope"/],
    ['an unknown decider', { decided: 'boss' }, /decided is "boss"/],
    ['no why', { why: '' }, /why is missing/],
    ['no say', { say: undefined }, /say is missing/],
    ['a say over two lines', { say: 'one\ntwo' }, /control character/],
    ['a path with a space', { anchors: [{ path: 'src/my file.ts' }] }, /no space and no #/],
    ['an unknown role', { anchors: [FACT.anchors[0], { role: 'spec', path: 'x.ts' }] }, /role is "spec"/],
    ['a bad id', { id: 'a b' }, /\.id must be/],
  ])('refuses %s', (_label, change, pattern) => {
    const built = skill.factsText({ purpose: 'p', facts: [{ ...FACT, ...change }] }, META);
    expect(built.text).toBeNull();
    expect(built.problems.join('\n')).toMatch(pattern);
  });
});

describe('checking .facts against the change', () => {
  const files: Record<string, Record<string, string>> = {
    head: { 'src/a.ts': 'export const LIMIT = 5;\n', 'test/a.test.ts': "it('caps at five', () => {});\n", 'docs/old.md': '# notes\n' },
    base: { 'src/gone.ts': 'export function legacyCap() {}\n' },
  };
  const ctx = { changed: new Set(['src/a.ts', 'test/a.test.ts', 'src/gone.ts']), removed: new Set(['src/gone.ts']), readHead: (p: string) => files.head[p] ?? null, readBase: (p: string) => files.base[p] ?? null };
  const problemsOf = (fact: Record<string, unknown>) => {
    const built = skill.factsText({ purpose: 'p', facts: [{ ...FACT, ...fact }] }, META);
    expect(built.problems).toEqual([]);
    return skill.factsSemanticProblems(skill.parseFacts(built.text as string), ctx).join('\n');
  };

  it('accepts anchors to changed code, a removed file read at the base, and context outside the diff', () => {
    expect(problemsOf({ anchors: [...FACT.anchors, { path: 'src/gone.ts', symbol: 'legacyCap' }, { role: 'context', path: 'docs/old.md' }] })).toBe('');
  });

  it('refuses a changed file that no fact or ceremony anchors, and exempts .lantern/', () => {
    const text = 'lantern-facts 1\n# 7\nfact + a.cap rules domain agent app\n#say a is capped.\n#why Callers size a buffer.\n@ src/a.ts#LIMIT\n';
    const changed = new Set([...ctx.changed, '.lantern/map/src.lantern']);
    const withCeremony = `${text}\nceremony tests\n#say The test is new.\n@test test/a.test.ts\n@ src/gone.ts\n`;
    const problems = (body: string) => skill.factsSemanticProblems(skill.parseFacts(body), { ...ctx, changed }).join('\n');
    expect(problems(text)).toBe('src/gone.ts: changed but anchored by no fact or ceremony\ntest/a.test.ts: changed but anchored by no fact or ceremony');
    expect(problems(withCeremony)).toBe('');
  });

  it.each([
    ['a code anchor outside the diff', [{ path: 'docs/old.md' }], /docs\/old\.md: the file is not in this pull request's diff/],
    ['an anchor to a file that is nowhere', [FACT.anchors[0], { role: 'doc', path: 'docs/ghost.md' }], /neither in the diff nor in the branch/],
    ['a symbol the file lacks', [{ path: 'src/a.ts', symbol: 'MAX' }], /"MAX" does not appear in the file/],
  ])('refuses %s', (_label, anchors, pattern) => {
    expect(problemsOf({ anchors })).toMatch(pattern);
  });

  it('refuses a hand-written fact with no why or an unknown role', () => {
    const text = `lantern-facts 1\n# 7\n#branch feat/cap\nfact + a.cap rules domain agent app\n#say a is capped.\n@ src/a.ts#LIMIT\n@spec src/a.ts\n`;
    const problems = skill.factsSemanticProblems(skill.parseFacts(text), ctx).join('\n');
    expect(problems).toMatch(/fact a\.cap has no #why/);
    expect(problems).toMatch(/unknown role "spec"/);
  });
});

describe('a code anchor must point at code the change touched', () => {
  const change = (added: number[], removedAfter: number[] = [], removedBefore: number[] = []) => ({ added: new Set(added), removedAfter, removedBefore: new Set(removedBefore) });
  const TS = ["import { a } from './a';", 'import {', '  b,', "} from './b';", 'export function f(', '  x: number,', '): number {', '  return x;', '}', 'export function g() {', '  return a() + b();', '}', ''].join('\n');

  it('finds the lines of single and multi-line imports', () => {
    expect([...skill.importLineSet(TS, '.ts')]).toEqual([1, 2, 3, 4]);
    expect([...skill.importLineSet('from a import (\n    b,\n)\nx = 1\n', '.py')]).toEqual([1, 2, 3]);
    expect([...skill.importLineSet("export {\n  a,\n} from './a';\nexport { b };\n", '.ts')]).toEqual([1, 2, 3]);
  });

  it.each([
    ['an added line in a multi-line signature block', 'f', change([8]), true],
    ['an added line that uses the symbol', 'b', change([11]), true],
    ['a removed line inside the block', 'g', change([], [10]), true],
    ['a removed line just after the block', 'f', change([], [9], [9]), false],
    ['an import-only symbol', 'b', change([8]), false],
    ['untouched code', 'g', change([8]), false],
    ['a file whose only changes are imports', 'a', change([1]), true],
    ['an added import and an added blank line', 'g', change([1, 13]), true],
  ])('%s', (_label, symbol, lines, touched) => {
    expect(skill.symbolTouched(TS, TS, symbol, lines, '.ts')).toBe(touched);
  });

  it.each([
    ['a multi-line generic signature', 'export function foo<\n  T extends X,\n>(a: T) {\n  return a;\n}\n', 'foo', 4, '.ts'],
    ['a multi-line template literal', 'const QUERY = `\n  SELECT a\n`;\n', 'QUERY', 2, '.ts'],
    ['a regex literal with brackets', 'function q(s) {\n  if (/[}]+}/.test(s)) return 1;\n  return 2;\n}\n', 'q', 3, '.ts'],
    ['a multi-line JSX element', 'const v = (\n  <Button\n    kind="a"\n    disabled={x}\n  />\n);\n', 'Button', 4, '.tsx'],
    ['a python def with a trailing comment', 'def f(a):  # noqa\n    x = 1\n    return x\n', 'f', 2, '.py'],
    ['a java method after an import', 'import java.util.List;\nclass A {\n    int limit() {\n        return 2;\n    }\n}\n', 'limit', 4, '.java'],
  ])('keeps the block of %s whole', (_label, text, symbol, line, extension) => {
    expect(skill.symbolTouched(text, text, symbol, change([line]), extension)).toBe(true);
  });

  it.each([
    ['an added decorator', '@Get()\nfindAll() {\n  return 1;\n}\n', 'findAll', 1, '.ts'],
    ['a changed multi-line decorator call', '@Component({\n  standalone: true,\n})\nclass Cmp {}\n', 'Cmp', 2, '.ts'],
    ['a changed python decorator', "@app.get('/a')\ndef view():\n    return 1\n", 'view', 1, '.py'],
  ])('counts %s as part of the definition', (_label, text, symbol, line, extension) => {
    expect(skill.symbolTouched(text, text, symbol, change([line]), extension)).toBe(true);
  });

  it.each([
    ['a template literal with text at column 0', 'export const PROMPT = `You help.\nBe brief.\nNever guess.\n`;\nexport const z = 1;\n', 'PROMPT', 3, '.ts'],
    ['a template whose text has an unmatched bracket', 'export function build() {\n  return `\n1) do this\n2) do that\n`;\n}\n', 'build', 3, '.ts'],
    ['a python docstring at column 0', 'def usage():\n    """\nUsage: tool\n"""\n    return 1\n', 'usage', 3, '.py'],
    ['a python return after a column-0 docstring', 'def usage():\n    """\nUsage: tool\n"""\n    return 1\n', 'usage', 5, '.py'],
  ])('keeps the block of %s whole', (_label, text, symbol, line, extension) => {
    expect(skill.symbolTouched(text, text, symbol, change([line]), extension)).toBe(true);
  });

  it.each([
    ['a removed top decorator', '@Get()\nfindAll() {\n  return 1;\n}\n', 'findAll', change([], [0], [1]), '.ts'],
    ['a removed union member', "export type Kind =\n  | 'a'\n", 'Kind', change([], [2], [3]), '.ts'],
    ['a removed chained call', 'const load = db\n  .select()\n', 'load', change([], [2], [3]), '.ts'],
  ])('accepts %s', (_label, text, symbol, lines, extension) => {
    expect(skill.symbolTouched(text, `${text}  X\n`, symbol, lines, extension)).toBe(true);
  });

  it('refuses an unchanged call, parameter or quoted line inside a changed function', () => {
    const text = 'export function outer(\n  limit: number,\n) {\n  validate(limit);\n  const label = "kept text";\n  return limit + 1;\n}\n';
    expect(skill.symbolTouched(text, text, 'outer', change([6]), '.ts')).toBe(true);
    expect(skill.symbolTouched(text, text, 'validate', change([6]), '.ts')).toBe(false);
    expect(skill.symbolTouched(text, text, '"kept text"', change([6]), '.ts')).toBe(false);
  });

  it('accepts a name added on its own line inside a multi-line re-export, with other changes in the file', () => {
    const text = "export {\n  Bar,\n  Foo,\n} from './x';\nexport const z = 2;\n";
    expect(skill.symbolTouched(text, text, 'Foo', change([3, 5]), '.ts')).toBe(true);
    expect(skill.symbolTouched(text, text, 'Bar', change([3, 5]), '.ts')).toBe(false);
  });

  it('does not swallow code after an import assignment', () => {
    const text = "import fs = require('fs');\n\nexport function load(p: string) {\n  return fs.read(p);\n}\nexport const z = 1;\n";
    expect(skill.symbolTouched(text, text, 'load', change([6]), '.ts')).toBe(false);
    expect(skill.symbolTouched(text, text, 'load', change([4]), '.ts')).toBe(true);
  });

  it('accepts a symbol whose own line was removed while the name survives elsewhere', () => {
    const head = 'function a() {}\nfunction validate() {}\n';
    const base = 'function a() {\n  validate();\n}\nfunction validate() {}\n';
    expect(skill.symbolTouched(head, base, 'validate', change([], [1], [2]), '.ts')).toBe(true);
  });

  it('accepts a file where an import and its blank line were removed', () => {
    const head = 'export function f() {}\n';
    const base = "import b from 'b';\n\nexport function f() {}\n";
    expect(skill.symbolTouched(head, base, 'f', change([], [0], [1, 2]), '.ts')).toBe(true);
  });

  it('accepts a python function whose last statement was removed', () => {
    const text = 'def g(a):\n    x = 1\n';
    expect(skill.symbolTouched(text, `${text}    log(x)\n`, 'g', change([], [2], [3]), '.py')).toBe(true);
  });
});
