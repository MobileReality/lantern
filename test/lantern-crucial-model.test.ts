import { describe, expect, it } from 'vitest';
import type { LanternPrFile, LanternRelation } from '../src/main/lantern';
import { crucialModelOf } from '../src/renderer/lib/lanterncrucialmodel';

const CRUCIAL = { path: 'src/join.ts', why: 'Joins the parts.' };

const SOURCE = [
  "import { fresh } from './fresh';",
  "import { stable } from './stable';",
  "import type { Shape } from './shape';",
  '',
  'const topLevel = fresh();',
  '',
  'function run(input: string) {',
  '  const a = stable(input);',
  '  return a;',
  '}',
  '',
  'const later = (input: string) => {',
  '  if (input) {',
  '    return other(input);',
  '  }',
  '  return 0;',
  '};',
].join('\n');

function rel(to: string, symbol: string | null, arrow: LanternRelation['arrow'] = '>', from = CRUCIAL.path): LanternRelation {
  return { from, arrow, to, ext: null, symbol, label: `${symbol} label` };
}

function file(path: string, kind: LanternPrFile['kind']): LanternPrFile {
  return { path, kind, mapped: true };
}

function input(over: Partial<Parameters<typeof crucialModelOf>[0]> = {}) {
  return {
    pr: { files: [file('src/fresh.ts', 'added'), file('src/other.ts', 'modified')] },
    crucial: CRUCIAL,
    relations: [rel('src/fresh.ts', 'fresh'), rel('src/stable.ts', 'stable'), rel('src/other.ts', 'other'), rel('src/shape.ts', 'Shape', '<')],
    incoming: [],
    text: SOURCE,
    diff: '',
    ...over,
  };
}

describe('crucialModelOf', () => {
  it('shows new and changed parts, counts the unchanged one as rest, and drops type-only relations', () => {
    const model = crucialModelOf(input());
    expect(model.shown.map((p) => [p.symbol, p.status])).toEqual([
      ['fresh', 'new'],
      ['other', 'changed'],
    ]);
    expect(model.rest).toBe(1);
    expect(model.shown.some((p) => p.symbol === 'Shape')).toBe(false);
  });

  it('shows an unchanged part when the diff adds its call line', () => {
    const diff = ['--- a/src/join.ts', '+++ b/src/join.ts', '@@ -6,2 +6,3 @@', ' ', ' function run(input: string) {', '+  const a = stable(input);'].join('\n');
    const model = crucialModelOf(input({ diff }));
    const stable = model.shown.find((p) => p.symbol === 'stable');
    expect(stable?.status).toBe('unchanged');
    expect(stable?.line).toBe(8);
    expect(model.rest).toBe(0);
  });

  it('does not show an unchanged part when the added line is another line', () => {
    const diff = ['@@ -8,0 +9,1 @@', '+  return a;'].join('\n');
    const model = crucialModelOf(input({ diff }));
    expect(model.shown.some((p) => p.symbol === 'stable')).toBe(false);
    expect(model.rest).toBe(1);
  });

  it('finds the enclosing function and its arrow form', () => {
    const model = crucialModelOf(input({ pr: { files: [file('src/stable.ts', 'modified'), file('src/other.ts', 'modified')] } }));
    expect(model.shown.find((p) => p.symbol === 'stable')?.fn).toBe('run()');
    expect(model.shown.find((p) => p.symbol === 'other')?.fn).toBe('later()');
  });

  it('gives no function for a call at top level', () => {
    const part = crucialModelOf(input()).shown.find((p) => p.symbol === 'fresh');
    expect(part?.line).toBe(5);
    expect(part?.fn).toBeNull();
  });

  it('sorts shown parts by function then call line and numbers their colours', () => {
    const files = [file('src/fresh.ts', 'added'), file('src/stable.ts', 'modified'), file('src/other.ts', 'modified')];
    const model = crucialModelOf(input({ pr: { files } }));
    expect(model.shown.map((p) => [p.symbol, p.color])).toEqual([
      ['fresh', 1],
      ['stable', 2],
      ['other', 3],
    ]);
  });

  it('skips the lines of a multi-line import', () => {
    const text = ['import {', '  fresh,', '  stable,', "} from './x';", '', 'function run() {', '  fresh();', '}'].join('\n');
    const part = crucialModelOf(input({ text })).shown.find((p) => p.symbol === 'fresh');
    expect(part?.line).toBe(7);
    expect(part?.fn).toBe('run()');
  });

  it('gives no function for a callback after an unrelated function', () => {
    const text = ['function run() {', '  return 1;', '}', 'const x = items.map((i) => {', '  return fresh(i);', '});'].join('\n');
    expect(crucialModelOf(input({ text })).shown.find((p) => p.symbol === 'fresh')?.fn).toBeNull();
  });

  it('gives no function for a class method after an unrelated function', () => {
    const text = ['function helper() {', '}', 'class A {', '  go() {', '    fresh();', '  }', '}'].join('\n');
    expect(crucialModelOf(input({ text })).shown.find((p) => p.symbol === 'fresh')?.fn).toBeNull();
  });

  it('finds an arrow function with a return type', () => {
    const text = ['const f = (x: string): number => {', '  return fresh(x);', '};'].join('\n');
    expect(crucialModelOf(input({ text })).shown.find((p) => p.symbol === 'fresh')?.fn).toBe('f()');
  });

  it('finds a call on a line that starts like an import', () => {
    const text = ['function run() {', '  importList.add(fresh);', '}'].join('\n');
    const part = crucialModelOf(input({ text })).shown.find((p) => p.symbol === 'fresh');
    expect(part?.line).toBe(2);
  });

  it('groups users by file with their symbols and the first label', () => {
    const incoming = [
      rel(CRUCIAL.path, 'a', '>', 'src/x.ts'),
      rel(CRUCIAL.path, 'b', '>', 'src/x.ts'),
      rel(CRUCIAL.path, 'a', '>', 'src/x.ts'),
      rel(CRUCIAL.path, null, '>', 'src/y.ts'),
    ];
    const { users } = crucialModelOf(input({ incoming }));
    expect(users).toEqual([
      { path: 'src/x.ts', symbols: ['a', 'b'], label: 'a label' },
      { path: 'src/y.ts', symbols: [], label: 'null label' },
    ]);
  });
});
