import fs from 'node:fs';
import { loadGraph } from '../../../src/main/lantern';

const [root, out] = process.argv.slice(2);

fs.writeFileSync(out, JSON.stringify(await loadGraph(root)));
