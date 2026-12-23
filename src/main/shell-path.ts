import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import os from 'node:os';
import { userShell } from './claude-bin';
import type { BinContext } from './claude-bin';
import { isSignalablePid, killChildTree } from './prockill';

const SHELL_PATH_TIMEOUT_MS = 10_000;
const SHELL_PATH_MISS_TTL_MS = 30_000;
const OUTPUT_DRAIN_MS = 500;
const MAX_OUTPUT_CHARS = 1_000_000;
const MARK_HEAD = '__LANTERN_';
const MARK_TAIL = 'PATH__';
const MARK = `${MARK_HEAD}${MARK_TAIL}`;
// The command must not contain the mark: a shell that echoes it would be read as the answer.
const PRINT_PATH = `printf %s ${MARK_HEAD} ${MARK_TAIL} "$PATH" ${MARK_HEAD} ${MARK_TAIL}`;

type ShellContext = Pick<BinContext, 'platform' | 'env'>;
const SHELL_PATH_FAILURE = { timeout: 'timeout', error: 'error' } as const;
type ShellPathFailure = (typeof SHELL_PATH_FAILURE)[keyof typeof SHELL_PATH_FAILURE];
type ShellOutput = { out: string } | { failure: ShellPathFailure };
type ShellPathRun = (shell: string, args: string[], env: NodeJS.ProcessEnv) => Promise<ShellOutput>;

interface ShellPath {
  path: string | null;
  shell: string | null;
  failure: ShellPathFailure | null;
}

interface ShellPathSource {
  get(): Promise<ShellPath>;
  forget(): void;
}

const NO_SHELL: ShellPath = { path: null, shell: null, failure: null };

function pathIn(out: string): string | null {
  const parts = out.split(MARK);
  return parts.length < 3 ? null : parts[parts.length - 2] || null;
}

async function stopTree(child: ChildProcess) {
  await killChildTree(child, 0);
  const pid = child.pid;
  if (pid === undefined || !isSignalablePid(pid)) return;
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {}
}

function runShell(shell: string, args: string[], env: NodeJS.ProcessEnv, timeoutMs = SHELL_PATH_TIMEOUT_MS): Promise<ShellOutput> {
  return new Promise((resolve) => {
    let out = '';
    let expired = false;
    // `detached` leaves the shell without a controlling terminal, so it cannot stop the job of a terminal that started the app.
    const child = spawn(shell, args, { env, cwd: os.homedir(), stdio: ['ignore', 'pipe', 'ignore'], detached: true });
    const done = (result: ShellOutput) => {
      child.stdout?.destroy();
      resolve(result);
    };
    const finish = () => {
      if (!expired) done({ out });
    };
    const timer = setTimeout(() => {
      expired = true;
      void stopTree(child).then(() => done({ failure: SHELL_PATH_FAILURE.timeout }));
    }, timeoutMs);
    child.stdout?.on('data', (data: Buffer) => {
      out = `${out}${data}`.slice(-MAX_OUTPUT_CHARS);
      if (pathIn(out)) finish();
    });
    child.on('error', () => {
      clearTimeout(timer);
      done({ failure: SHELL_PATH_FAILURE.error });
    });
    // A program the rc file leaves behind keeps the pipe open, so `close` alone may never come.
    child.on('exit', () => {
      clearTimeout(timer);
      setTimeout(finish, OUTPUT_DRAIN_MS);
    });
    child.on('close', finish);
  });
}

async function readShellPath(ctx: ShellContext, run: ShellPathRun = runShell): Promise<ShellPath> {
  if (ctx.platform === 'win32') return NO_SHELL;
  const shell = userShell(ctx);
  const env: NodeJS.ProcessEnv = { ...ctx.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = await run(shell, ['-ilc', PRINT_PATH], env).catch((): ShellOutput => ({ failure: SHELL_PATH_FAILURE.error }));
  if ('failure' in result) return { path: null, shell, failure: result.failure };
  const path = pathIn(result.out);
  return { path, shell, failure: path ? null : SHELL_PATH_FAILURE.error };
}

function createShellPath(ctx: ShellContext, run: ShellPathRun = runShell, now: () => number = Date.now): ShellPathSource {
  let cached: { value: ShellPath; at: number } | null = null;
  let pending: Promise<ShellPath> | null = null;
  return {
    get() {
      if (cached && (!cached.value.failure || now() - cached.at < SHELL_PATH_MISS_TTL_MS)) return Promise.resolve(cached.value);
      pending ??= readShellPath(ctx, run).then((value) => {
        cached = { value, at: now() };
        pending = null;
        return value;
      });
      return pending;
    },
    forget() {
      cached = null;
    },
  };
}

let source: ShellPathSource | null = null;

// No shell is started until the app installs a source, so a test never runs the user's own shell by accident.
function useShellPath(next: ShellPathSource | null) {
  source = next;
}

function shellPath(): Promise<ShellPath> {
  return source ? source.get() : Promise.resolve(NO_SHELL);
}

function forgetShellPath() {
  source?.forget();
}

function mergePaths(first: string, second: string) {
  return [...new Set([...first.split(':'), ...second.split(':')].filter(Boolean))].join(':');
}

function withShellPath(env: NodeJS.ProcessEnv, found: ShellPath = NO_SHELL): NodeJS.ProcessEnv {
  return found.path ? { ...env, PATH: mergePaths(found.path, env.PATH ?? '') } : env;
}

export { NO_SHELL, SHELL_PATH_FAILURE, SHELL_PATH_MISS_TTL_MS, SHELL_PATH_TIMEOUT_MS, createShellPath, forgetShellPath, mergePaths, readShellPath, runShell, shellPath, useShellPath, withShellPath };
export type { ShellOutput, ShellPath, ShellPathFailure, ShellPathRun, ShellPathSource };
