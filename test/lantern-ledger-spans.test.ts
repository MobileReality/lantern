import { describe, expect, it } from 'vitest';
import { symbolHit, symbolSpans } from '../src/renderer/lib/lanternledgerspans';

const lines = (...rows: string[]) => rows.join('\n');
const spans = (text: string, symbol: string, changed?: number[]) => symbolSpans(text, symbol, 'src/a.ts', changed ? new Set(changed) : undefined);

describe('a definition that spans several lines', () => {
  it('takes the body of a method whose parameter object closes on a line of its own', () => {
    const text = lines('class A {', '  async createResponse(params: {', '    a: string;', '  }): Promise<X> {', '    const x = 1;', '    return x;', '  }', '', '  other() {}', '}');
    expect(spans(text, 'createResponse')).toEqual([[2, 7]]);
  });

  it('takes the body of an arrow function whose destructured props close on a line of their own', () => {
    const text = lines('export const Panel = ({', '  title,', '}: Props) => {', '  return title;', '};', '', 'export const Other = 1;');
    expect(spans(text, 'Panel')).toEqual([[1, 5]]);
  });

  it('takes the body of a function whose arguments end in a typed closing parenthesis', () => {
    const text = lines('function load(', '  a: string,', '  b: number,', '): Promise<X> {', '  return run(a, b);', '}', '', 'const next = 1;');
    expect(spans(text, 'load')).toEqual([[1, 6]]);
  });

  it('still ends a block at its closing line when nothing opens after it', () => {
    const text = lines('const config = {', '  a: 1,', '};', 'const next = 2;');
    expect(spans(text, 'config')).toEqual([[1, 3]]);
  });
});

describe('a definition with modifiers', () => {
  it.each([
    ['private async', '  private async freeze(now: number) {'],
    ['public static', '  public static freeze(now: number) {'],
    ['protected', '  protected freeze(now: number) {'],
    ['override', '  override freeze(now: number) {'],
    ['protected override async', '  protected override async freeze(now: number) {'],
    ['an async generator', '  private async *freeze(now: number) {'],
  ])('wins over a call site above it: %s', (_label, signature) => {
    const text = lines('class S {', '  run() {', '    this.freeze(now);', '    await this.freeze(now);', '    yield* this.freeze(now);', '  }', '', signature, '    this.value = now;', '  }', '}');
    expect(spans(text, 'freeze')).toEqual([[8, 10]]);
  });

  it.each([
    ['readonly', '  private readonly limit = 5;'],
    ['abstract', '  abstract limit(): number;'],
    ['an optional property', '  limit?: number;'],
  ])('is found as a property or declaration: %s', (_label, declaration) => {
    const text = lines('class S {', '  total = this.limit + 1;', declaration, '}');
    expect(spans(text, 'limit')).toEqual([[3, 3]]);
  });

  it('never takes a call through this, await or yield for a definition', () => {
    const text = lines('class S {', '  run() {', '    this.freeze(now);', '    await this.freeze(now);', '    yield* this.freeze(now);', '  }', '}');
    expect(symbolHit(text, 'freeze', 'src/a.ts').defined).toBe(false);
  });

  it.each([
    ['a call with its arguments on several lines', ['foo(', '  1,', ');']],
    ['a call chained into a callback', ['foo(x).then(() => {', '  done();', '});']],
  ])('does not take %s above the method for its definition', (_label, call) => {
    const text = lines(...call, '', 'class A {', '  foo(x) {', '    return x;', '  }', '}');
    const at = call.length + 3;
    expect(spans(text, 'foo')).toEqual([[at, at + 2]]);
  });

  it('does not take a bare call statement for a definition when a real one follows', () => {
    const text = lines('freeze(now);', '', 'function freeze(at) {', '  return at;', '}');
    expect(spans(text, 'freeze')).toEqual([[3, 5]]);
  });
});

describe('a const enum', () => {
  it('is a definition', () => {
    expect(spans(lines('const a = Mode.On;', 'export const enum Mode {', '  On,', '}'), 'Mode', [1])).toEqual([[2, 4]]);
  });
});

describe('a definition in another language', () => {
  it.each([
    ['python', ['def load(x):', '    return x + 1', '', 'y = load(2)'], [[1, 2]]],
    ['rust', ['pub fn load(x: i32) -> i32 {', '    x + 1', '}', '', 'let y = load(2);'], [[1, 3]]],
    ['go', ['func (s *Store) load(x int) int {', '\treturn x + 1', '}', '', 'y := s.load(2)'], [[1, 3]]],
  ])('prefers the %s definition to a changed call', (_label, rows, expected) => {
    expect(spans(lines(...rows), 'load', [2, rows.length])).toEqual(expected);
  });
});

describe('a symbol with no definition in the file', () => {
  const imported = lines("import { useState } from 'react';", '', 'export function A() {', '  const [a] = useState(1);', '  return a;', '}', '', 'export function B() {', '  const [b] = useState(2);', '  return b;', '}');

  it('lands on the first use, not on the import', () => {
    expect(spans(imported, 'useState')).toEqual([[4, 4]]);
  });

  it('prefers the lines the pull request changed', () => {
    expect(spans(imported, 'useState', [9])).toEqual([[9, 9]]);
  });

  it('takes every changed use and leaves the unchanged ones out', () => {
    expect(spans(imported, 'useState', [4, 9])).toEqual([[4, 4], [9, 9]]);
  });

  it('prefers a changed import to an unchanged use', () => {
    expect(spans(imported, 'useState', [1])).toEqual([[1, 1]]);
  });

  it('falls back to the first use when none of them changed', () => {
    expect(spans(imported, 'useState', [11])).toEqual([[4, 4]]);
  });

  it('lands on a decorator, not on the import', () => {
    const text = lines("import { Unique } from 'typeorm';", '', '@Entity()', "@Unique(['a', 'b'])", 'export class Item {}');
    expect(spans(text, 'Unique')).toEqual([[4, 4]]);
  });

  it('lands on a module name inside imports, not on the import', () => {
    const text = lines("import { UsersModule } from './users';", '', '@Module({', '  imports: [UsersModule],', '})', 'export class AppModule {}');
    expect(spans(text, 'UsersModule')).toEqual([[3, 5]]);
  });

  it('treats a name inside a multi-line import as an import line', () => {
    const text = lines('import {', '  Unique,', '  Entity,', "} from 'typeorm';", '', "@Unique(['a'])", 'export class Item {}');
    expect(spans(text, 'Unique')).toEqual([[6, 6]]);
  });

  it('uses the import line only when nothing else is left, and the changed one first', () => {
    const text = lines("import { Unique } from 'a';", "import { Unique as Other } from 'b';");
    expect(spans(text, 'Unique')).toEqual([[1, 1]]);
    expect(spans(text, 'Unique', [2])).toEqual([[2, 2]]);
  });

  it('keeps a definition ahead of any use, changed or not', () => {
    const text = lines('const a = helper(1);', '', 'function helper(x) {', '  return x;', '}');
    expect(spans(text, 'helper', [1])).toEqual([[3, 5]]);
  });
});

describe('symbolHit', () => {
  it('says whether the symbol is defined or only used', () => {
    expect(symbolHit('export const LIMIT = 5;', 'LIMIT', 'src/a.ts')).toEqual({ spans: [[1, 1]], defined: true });
    expect(symbolHit('const x = LIMIT;', 'LIMIT', 'src/a.ts')).toEqual({ spans: [[1, 1]], defined: false });
    expect(symbolHit('nothing here', 'LIMIT', 'src/a.ts')).toEqual({ spans: [], defined: false });
  });
});
