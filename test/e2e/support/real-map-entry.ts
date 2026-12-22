import fs from 'node:fs';
import { loadGraph } from '../../../src/main/lantern';
import { readPrFacts } from '../../../src/main/lantern-facts';

const [root, out, factsOut] = process.argv.slice(2);

const map = await loadGraph(root);
fs.writeFileSync(out, JSON.stringify(map));
fs.writeFileSync(factsOut, JSON.stringify(Object.fromEntries(await Promise.all(map.prs.map(async (pr) => [pr.id, await readPrFacts(root, pr.id)])))));
