import path from 'node:path';
import { BaseSequencer } from 'vitest/node';
import type { TestSpecification } from 'vitest/node';
import weights from './shard-weights.json';

const DEFAULT_WEIGHT = 1;

const weightOf = (key: string) => (weights as Record<string, number>)[key] ?? DEFAULT_WEIGHT;

function balance<T>(items: { item: T; key: string }[], count: number): T[][] {
  const bins = Array.from({ length: count }, () => ({ total: 0, items: [] as T[] }));
  const heaviestFirst = [...items].sort((a, b) => weightOf(b.key) - weightOf(a.key) || (a.key < b.key ? -1 : 1));
  for (const { item, key } of heaviestFirst) {
    const lightest = bins.reduce((best, bin) => (bin.total < best.total ? bin : best));
    lightest.total += weightOf(key);
    lightest.items.push(item);
  }
  return bins.map((bin) => bin.items);
}

class BalancedSequencer extends BaseSequencer {
  async shard(files: TestSpecification[]) {
    const { root, shard } = this.ctx.config;
    if (!shard) return files;
    const keyed = files.map((item) => ({ item, key: path.relative(root, item.moduleId).split(path.sep).join('/') }));
    return balance(keyed, shard.count)[shard.index - 1];
  }
}

export { BalancedSequencer, balance, weightOf };
