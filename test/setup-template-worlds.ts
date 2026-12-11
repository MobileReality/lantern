import fs from 'node:fs';
import { afterAll } from 'vitest';

const TEMPLATE_DIRS = Symbol.for('ccm.test.templateWorldDirs');

afterAll(() => {
  const dirs = (globalThis as unknown as Record<symbol, Set<string> | undefined>)[TEMPLATE_DIRS];
  if (!dirs) return;
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  dirs.clear();
});
