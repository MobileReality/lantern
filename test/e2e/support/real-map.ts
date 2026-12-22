import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const entry = path.join(process.cwd(), 'test/e2e/support/real-map-entry.ts');

async function writeRealMap(root: string, scratch: string) {
  const bundle = path.join(scratch, 'real-map.mjs');
  const out = path.join(scratch, 'map.json');
  const factsOut = path.join(scratch, 'facts.json');
  await build({ entryPoints: [entry], outfile: bundle, bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'silent' });
  execFileSync(process.execPath, [bundle, root, out, factsOut]);
  return { path: out, factsPath: factsOut, map: JSON.parse(fs.readFileSync(out, 'utf8')) };
}

export { writeRealMap };
