import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NO_SHELL, SHELL_PATH_MISS_TTL_MS, SHELL_PATH_TIMEOUT_MS, createShellPath, mergePaths, readShellPath, runShell, shellPath, useShellPath, withShellPath } from '@main/shell-path';
import type { ShellOutput } from '@main/shell-path';
import { isAlive } from './helpers/fake-claude';
import { POSIX } from './helpers/platform';
import { functionBody } from './helpers/source-blocks';

const MARK = '__LANTERN_PATH__';
const printed = (value: string) => `${MARK}${value}${MARK}`;
const mac = (env: NodeJS.ProcessEnv = {}) => ({ platform: 'darwin' as const, env: { SHELL: '/bin/zsh', ...env } });
const answering = (output: ShellOutput) => vi.fn(async (_shell: string, _args: string[], _env: NodeJS.ProcessEnv) => output);

describe('reading PATH from the user shell', () => {
  it('asks an interactive login shell and ignores what the rc files print around the markers', async () => {
    const run = answering({ out: `welcome\n\x1b]0;title\x07${printed('/nvm/bin:/usr/bin')}\ngoodbye\n` });
    expect(await readShellPath(mac({ ELECTRON_RUN_AS_NODE: '1', SHELL: '/opt/bin/zsh' }), run)).toEqual({ path: '/nvm/bin:/usr/bin', shell: '/opt/bin/zsh', failure: null });
    const [shell, args, env] = run.mock.calls[0];
    expect(shell).toBe('/opt/bin/zsh');
    expect(args[0]).toBe('-ilc');
    expect(args[1]).toContain('"$PATH"');
    expect(env).not.toHaveProperty('ELECTRON_RUN_AS_NODE');
  });

  it('is not fooled by a shell that echoes the command before running it', async () => {
    const script = `process.stdout.write(process.argv[1]); setTimeout(() => process.stdout.write('${printed('/real/bin')}'), 200)`;
    const found = await readShellPath(mac(), (_shell, args, env) => runShell(process.execPath, ['-e', script, args[1]], env));
    expect(found.path).toBe('/real/bin');
  });

  it.skipIf(!POSIX)('asks with a command a plain sh turns into the marked PATH', async () => {
    const found = await readShellPath(mac(), (_shell, args) => runShell('/bin/sh', ['-c', args[1]], { PATH: '/first:/second folder' }));
    expect(found.path).toBe('/first:/second folder');
  });

  it.each([
    ['darwin', '/bin/zsh'],
    ['linux', '/bin/bash'],
  ] as const)('falls back to the usual shell of %s when SHELL is not set', async (platform, shell) => {
    const run = answering({ out: printed('/a') });
    await readShellPath({ platform, env: {} }, run);
    expect(run.mock.calls[0][0]).toBe(shell);
  });

  it.each([
    ['a timeout', { failure: 'timeout' }, 'timeout'],
    ['an error', { failure: 'error' }, 'error'],
    ['output without the markers', { out: '/nvm/bin:/usr/bin\n' }, 'error'],
    ['an empty PATH', { out: printed('') }, 'error'],
  ] as const)('keeps the current PATH after %s', async (_name, output, failure) => {
    const found = await readShellPath(mac(), answering(output));
    expect(found).toEqual({ path: null, shell: '/bin/zsh', failure });
    const env = { PATH: '/usr/bin:/bin' };
    expect(withShellPath(env, found)).toBe(env);
  });

  it('treats a runner that throws as a failed shell', async () => {
    expect(await readShellPath(mac(), async () => Promise.reject(new Error('boom')))).toMatchObject({ path: null, failure: 'error' });
  });

  it('starts no shell on Windows and leaves the environment as it was', async () => {
    const run = answering({ out: printed('/nvm/bin') });
    const found = await readShellPath({ platform: 'win32', env: { Path: 'C:\\Windows' } }, run);
    const env = { Path: 'C:\\Windows' };
    expect(run).not.toHaveBeenCalled();
    expect(found).toEqual(NO_SHELL);
    expect(withShellPath(env, found)).toBe(env);
  });
});

describe('merging the shell PATH with the current one', () => {
  it('puts the shell folders first and keeps each folder once', () => {
    expect(mergePaths('/nvm/bin:/usr/bin:/nvm/bin', '/usr/bin:/bin::/extra')).toBe('/nvm/bin:/usr/bin:/bin:/extra');
  });

  it('changes PATH only', () => {
    const env = { PATH: '/usr/bin:/bin', HOME: '/h' };
    expect(withShellPath(env, { path: '/nvm/bin', shell: '/bin/zsh', failure: null })).toEqual({ PATH: '/nvm/bin:/usr/bin:/bin', HOME: '/h' });
    expect(env.PATH).toBe('/usr/bin:/bin');
  });
});

describe('remembering the answer', () => {
  it('asks once, and shares the answer in flight with everyone waiting', async () => {
    const run = answering({ out: printed('/a') });
    const source = createShellPath(mac(), run);
    const [first, second] = await Promise.all([source.get(), source.get()]);
    expect(second).toBe(first);
    await source.get();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('asks again after a failure once the wait is over, and then keeps the success', async () => {
    let clock = 1_000;
    const run = vi.fn<() => Promise<ShellOutput>>().mockResolvedValueOnce({ failure: 'timeout' }).mockResolvedValue({ out: printed('/nvm/bin') });
    const source = createShellPath(mac(), run, () => clock);
    expect((await source.get()).failure).toBe('timeout');
    clock += SHELL_PATH_MISS_TTL_MS - 1;
    expect((await source.get()).failure).toBe('timeout');
    expect(run).toHaveBeenCalledTimes(1);
    clock += 1;
    expect((await source.get()).path).toBe('/nvm/bin');
    clock += SHELL_PATH_MISS_TTL_MS * 10;
    await source.get();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('asks again after being told to forget', async () => {
    const run = answering({ out: printed('/a') });
    const source = createShellPath(mac(), run);
    await source.get();
    source.forget();
    await source.get();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('starts nothing until the app installs a source', async () => {
    expect(await shellPath()).toEqual(NO_SHELL);
    useShellPath(createShellPath(mac(), answering({ out: printed('/a') })));
    try {
      expect((await shellPath()).path).toBe('/a');
    } finally {
      useShellPath(null);
    }
  });

  it('is installed and asked when the app starts, without waiting for the answer', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.ts'), 'utf8');
    const init = functionBody(main, 'init').text;
    expect(init).toContain('useShellPath(createShellPath({ platform: process.platform, env: process.env }));');
    expect(init).toContain('void shellPath();');
  });

  it('waits clearly longer than an interactive shell takes to start', () => {
    expect(SHELL_PATH_TIMEOUT_MS).toBeGreaterThanOrEqual(10_000);
  });
});

describe('running the shell', () => {
  const dirs: string[] = [];
  const pids: number[] = [];

  afterEach(() => {
    for (const pid of pids.splice(0)) if (isAlive(pid)) process.kill(pid, 'SIGKILL');
    for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  const node = (script: string, timeoutMs?: number) => runShell(process.execPath, ['-e', script], process.env, timeoutMs);
  const pidFile = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccm-shell-path-'));
    dirs.push(dir);
    return path.join(dir, 'pids');
  };
  const recorded = (file: string) => {
    const found = fs.readFileSync(file, 'utf8').split(' ').map(Number);
    pids.push(...found);
    return found;
  };
  const leaveChild = (stdout: 'inherit' | 'ignore') => `const c = require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: ['ignore', '${stdout}', 'ignore'] }); c.unref();`;

  it('gives back what the shell printed', async () => {
    expect(await node(`process.stdout.write('hello ${printed('/a')} bye')`)).toEqual({ out: `hello ${printed('/a')} bye` });
  });

  it('reports a shell that cannot be started', async () => {
    expect(await runShell(path.join(os.tmpdir(), 'ccm-no-such-shell'), [], process.env)).toEqual({ failure: 'error' });
  });

  it.skipIf(!POSIX).each([
    ['with the markers', printed('/a')],
    ['without them', 'nothing useful'],
  ])('answers %s although a program left behind keeps the pipe open', async (_name, text) => {
    const file = pidFile();
    const script = `${leaveChild('inherit')} require('fs').writeFileSync(${JSON.stringify(file)}, String(c.pid)); process.stdout.write(${JSON.stringify(text)});`;
    const result = await node(script);
    recorded(file);
    expect(result).toEqual({ out: text });
  });

  it.skipIf(!POSIX)('on timeout leaves nothing it started running, not even a child in its own group', async () => {
    const file = pidFile();
    const script = `${leaveChild('ignore')} require('fs').writeFileSync(${JSON.stringify(file)}, process.pid + ' ' + c.pid); setInterval(() => {}, 1000);`;
    const result = await node(script, 3_000);
    const [shell, child] = recorded(file);
    expect(result).toEqual({ failure: 'timeout' });
    await vi.waitFor(() => expect([isAlive(shell), isAlive(child)]).toEqual([false, false]));
  });
});
