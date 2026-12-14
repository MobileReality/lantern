import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { balance, weightOf } from './support/balanced-sequencer';

const ROOT = path.resolve(__dirname, '..');

function testFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'e2e' || entry.name === 'node_modules' ? [] : testFiles(full);
    return entry.name.endsWith('.test.ts') ? [path.relative(ROOT, full).split(path.sep).join('/')] : [];
  });
}

const FILES = testFiles(path.join(ROOT, 'test'));
const weightSum = (files: string[]) => files.reduce((sum, file) => sum + weightOf(file), 0);

describe.each([3, 4, 5])('balanced shards of %i', (count) => {
  const shards = balance(
    FILES.map((item) => ({ item, key: item })),
    count,
  );

  it('give every test file to exactly one shard', () => {
    expect(shards).toHaveLength(count);
    expect(shards.flat().sort()).toEqual([...FILES].sort());
  });

  it('keep the heaviest shard within 10 percent of an even split', () => {
    const ideal = weightSum(FILES) / count;
    for (const shard of shards) expect(weightSum(shard)).toBeLessThanOrEqual(ideal * 1.1);
  });

  it('put the same files in the same shard whatever order they arrive in', () => {
    const again = balance(
      [...FILES].reverse().map((item) => ({ item, key: item })),
      count,
    );
    expect(again.map((shard) => [...shard].sort())).toEqual(shards.map((shard) => [...shard].sort()));
  });
});
