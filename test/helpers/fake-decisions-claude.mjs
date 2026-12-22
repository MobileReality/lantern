#!/usr/bin/env node
import path from 'node:path';
import { playMapPhase, playRunPhase, openPr, projectEnv } from './decisions-world.mjs';

const argv = process.argv.slice(2);
const prompt = argv[argv.indexOf('-p') + 1] ?? '';
const dir = process.cwd();
const kind = process.env.FAKE_DECISIONS_KIND;
const flags = new Set((process.env.FAKE_DECISIONS_FLAGS ?? '').split(',').filter(Boolean));
const env = projectEnv(dir);
const claudeProjects = path.join(process.env.HOME, '.claude', 'projects');
const options = { dir, kind, flags, claudeProjects, env };

async function openPullRequest(branch) {
  const name = path.basename(dir);
  const pr = openPr(name, branch);
  const res = await fetch(`http://127.0.0.1:${env.MOCK_BB_PORT}/2.0/repositories/e2e/${name}/pullrequests`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'feat: change the todo list', description: 'd', source: pr.source, destination: pr.destination }),
  });
  if (!res.ok) throw new Error(`mock answered ${res.status}`);
}

if (prompt.includes('lantern-setup')) playMapPhase(options);
else await openPullRequest(playRunPhase(options));

console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, total_cost_usd: 0.01, permission_denials: [], result: 'done' }));
