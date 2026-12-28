import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as agent from '@main/agent';
import { PROVIDERS_VAR, injectionOf } from '@main/auth/spawn-env';
import { createShellPath, useShellPath } from '@main/shell-path';
import type { ShellOutput } from '@main/shell-path';
import { VIEW, say } from '@shared/lantern-plan-messages';
import { POSIX } from './helpers/platform';

const spawned = vi.hoisted(() => ({ envs: [] as NodeJS.ProcessEnv[], processes: [] as EventEmitter[] }));

vi.mock('node:child_process', () => ({
  spawn: (_bin: string, _args: string[], opts: { env: NodeJS.ProcessEnv }) => {
    spawned.envs.push(opts.env);
    const p = new EventEmitter() as EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; stdin: null; kill: () => boolean };
    p.stdout = new EventEmitter();
    p.stderr = new EventEmitter();
    p.stdin = null;
    p.kill = () => true;
    spawned.processes.push(p);
    return p;
  },
}));

const PROVIDERS = ['claude', 'codex'] as const;
const printed = (value: string): ShellOutput => ({ out: `rc noise __LANTERN_PATH__${value}__LANTERN_PATH__` });
const dirs: string[] = [];

function folder(...files: string[]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccm-run-path-'));
  dirs.push(dir);
  for (const file of files) fs.writeFileSync(path.join(dir, file), '', { mode: 0o755 });
  return dir;
}

function installShell(answer: () => Promise<ShellOutput>) {
  const run = vi.fn(answer);
  useShellPath(createShellPath({ platform: 'darwin', env: {} }, run));
  return run;
}

function deferredShell() {
  let release: (output: ShellOutput) => void = () => {};
  const answer = new Promise<ShellOutput>((resolve) => (release = resolve));
  installShell(() => answer);
  return async (value: string) => {
    release(printed(value));
    await new Promise((resolve) => setImmediate(resolve));
  };
}

let bare: string;

function startRun(options: Partial<Parameters<typeof agent.start>[0]> = {}) {
  return agent.start({ project: folder(), kind: 'lantern', onEvent: () => {}, ...options });
}

beforeEach(() => {
  bare = folder(process.platform === 'win32' ? 'codex.exe' : 'codex');
  vi.stubEnv('PATH', bare);
  vi.stubEnv('LANTERN_CLAUDE_BIN', '');
  vi.stubEnv('GITHUB_TOKEN', '');
  agent.setConfiguredBin(() => process.execPath);
});

afterEach(async () => {
  const cancelling = agent.cancel();
  spawned.processes.splice(0).forEach((child) => { child.emit('close', null); });
  await cancelling;
  useShellPath(null);
  agent.setConfiguredBin(() => '');
  vi.unstubAllEnvs();
  spawned.envs.length = 0;
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('the PATH of a run', () => {
  it.skipIf(!POSIX).each(PROVIDERS)('gives a %s run the shell folders first, once each, next to the rest of its environment', async (provider) => {
    const nvm = folder('node');
    installShell(async () => printed(`${nvm}:${bare}`));
    vi.stubEnv('PATH', `${bare}:/usr/bin`);
    vi.stubEnv('ELECTRON_RUN_AS_NODE', '1');
    const credentialEnv = injectionOf({ github: { secret: 'ghp_lantern_token', login: 'work' } });
    expect(await startRun({ provider, credentialEnv })).toMatchObject({ ok: true });
    const env = spawned.envs[0];
    expect(env.PATH).toBe(`${nvm}:${bare}:/usr/bin`);
    expect(env).toMatchObject({ GITHUB_TOKEN: 'ghp_lantern_token', [PROVIDERS_VAR]: 'github', LANTERN_LANG: 'en' });
    expect(env.ELECTRON_RUN_AS_NODE).toBeUndefined();
  });

  it.each(PROVIDERS)('leaves PATH of a %s run alone on Windows and starts no shell', async (provider) => {
    const run = vi.fn(async () => printed('/elsewhere'));
    useShellPath(createShellPath({ platform: 'win32', env: {} }, run));
    const withNode = folder('node', 'node.exe');
    vi.stubEnv('PATH', `${withNode}${path.delimiter}${bare}`);
    expect(await startRun({ provider })).toMatchObject({ ok: true });
    expect(spawned.envs[0].PATH ?? spawned.envs[0].Path).toBe(`${withNode}${path.delimiter}${bare}`);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('a run that starts before the shell has answered', () => {
  it.skipIf(!POSIX).each(PROVIDERS)('waits for it, and a second %s start is refused meanwhile', async (provider) => {
    const release = deferredShell();
    const nvm = folder('node');
    const first = startRun({ provider });
    expect(agent.isRunning()).toBe(true);
    expect(agent.runningProvider()).toBe(provider);
    expect(await startRun({ provider })).toEqual({ ok: false, error: 'already running' });
    expect(spawned.envs).toEqual([]);
    await release(nvm);
    expect(await first).toMatchObject({ ok: true });
    expect(spawned.envs).toHaveLength(1);
    expect(spawned.envs[0].PATH).toBe(`${nvm}:${bare}`);
  });

  it.each(PROVIDERS)('can be cancelled while it waits, so no %s agent is ever started', async (provider) => {
    const release = deferredShell();
    const events: agent.AgentEvent[] = [];
    const first = startRun({ provider, onEvent: (event) => events.push(event) });
    await agent.cancel();
    expect(await first).toEqual({ ok: false, cancelled: true });
    expect(events).toEqual([{ kind: 'cancelled' }]);
    expect(agent.isRunning()).toBe(false);
    expect(agent.runningProvider()).toBeNull();
    await release(folder('node'));
    expect(spawned.envs).toEqual([]);
  });

  it.skipIf(!POSIX)('leaves the slot free for the next run once cancelled', async () => {
    const release = deferredShell();
    const first = startRun();
    await agent.cancel();
    const second = startRun();
    await release(folder('node'));
    expect(await first).toMatchObject({ cancelled: true });
    expect(await second).toMatchObject({ ok: true });
    expect(spawned.envs).toHaveLength(1);
  });
});

describe('a map run without node', () => {
  it.each(PROVIDERS)('does not start a %s agent, writes nothing and says where it looked', async (provider) => {
    const project = folder();
    const res = await startRun({ project, provider, kind: 'lantern-refresh' });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Node.js was not found');
    expect(res.error).toContain(`looked for node in: ${bare}.`);
    expect(res.error).toContain('Install Node.js');
    expect(spawned.envs).toEqual([]);
    expect(fs.readdirSync(project)).toEqual([]);
    expect(agent.isRunning()).toBe(false);
  });

  it.skipIf(!POSIX)('runs when only the shell has node', async () => {
    installShell(async () => printed(folder('node')));
    expect(await startRun()).toMatchObject({ ok: true });
  });

  it.skipIf(!POSIX).each([
    ['timeout', 'did not print your PATH within 10 seconds'],
    ['error', 'could not read your PATH'],
  ] as const)('says the shell failed (%s), not that Node.js is missing', async (failure, words) => {
    installShell(async () => ({ failure }));
    const res = await startRun();
    expect(res.error).toContain(words);
    expect(res.error).toContain('/bin/zsh');
    expect(res.error).toContain(bare);
    expect(res.error).not.toContain('Node.js was not found');
  });

  it.skipIf(!POSIX)('asks the shell again on the next try, so installing Node.js is enough', async () => {
    const nvm = folder('node');
    const run = vi.fn<() => Promise<ShellOutput>>().mockResolvedValueOnce(printed('/nowhere')).mockResolvedValue(printed(nvm));
    useShellPath(createShellPath({ platform: 'darwin', env: {} }, run));
    expect((await startRun()).ok).toBe(false);
    expect((await startRun()).ok).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('does not hold back a run that needs no node of its own', async () => {
    const project = folder();
    fs.mkdirSync(path.join(project, '.claude', 'skills', 'lantern-plan'), { recursive: true });
    const res = await startRun({ project, kind: 'plan-fix', target: 'a*.plan' });
    expect(res.error).toBe(say(VIEW.FIX_BAD_TARGET, { file: 'a*.plan' }));
  });
});
