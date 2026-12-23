import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProcStart } from '../src/main/serveweb-leftover';
import type { ServerState } from '../src/main/serveweb-state';

const CLAUDE_AND_CODEX = ['anthropic.claude-code-2.0.0', 'openai.chatgpt-1.0.0'];
const DIRECT_BIN = '/store/bin/code-server';
const STATE_FILE = 'editor-server.json';
const SERVER_PID = 4242;

interface FakeChild extends EventEmitter {
  stdout: PassThrough;
  stderr: PassThrough;
}

const spawned: { bin: string; args: string[]; env: NodeJS.ProcessEnv | undefined; child: FakeChild }[] = [];

function fakeChild(): FakeChild {
  return Object.assign(new EventEmitter(), { pid: SERVER_PID, stdout: new PassThrough(), stderr: new PassThrough() });
}

vi.mock('node:child_process', () => ({
  spawn: vi.fn((bin: string, args: string[], opts?: { env?: NodeJS.ProcessEnv }) => {
    const child = fakeChild();
    spawned.push({ bin, args, env: opts?.env, child });
    return child;
  }),
}));

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  const fake = {
    ...actual,
    existsSync: () => true,
    readdirSync: () => CLAUDE_AND_CODEX,
    readFileSync: () => '',
    writeFileSync: () => undefined,
  };
  return { ...fake, default: fake };
});

vi.mock('../src/main/serveweb-settings', () => ({ ensureEditorSettingsFile: () => undefined }));
vi.mock('../src/main/serveweb-reclaim', () => ({ KILL_GRACE_MS: 0, reclaimPort: async () => 'free' }));
const previousPorts: number[] = [];
vi.mock('../src/main/serveweb-port', () => ({
  choosePort: async (_claim: string, _preferred: number, previous: number) => {
    previousPorts.push(previous);
    return 9999;
  },
}));
let savedState: ServerState = {};
vi.mock('../src/main/serveweb-state', () => ({
  readServerState: () => structuredClone(savedState),
  updateServerState: (_file: string, patch: ServerState) => {
    savedState = { ...savedState, ...patch };
  },
}));
let processRows: ProcStart[] = [];
vi.mock('../src/main/serveweb-leftover', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/main/serveweb-leftover')>()),
  windowsProcesses: async () => processRows,
}));
const probed: number[] = [];
const pageByPort: Record<number, string> = {};

vi.mock('../src/main/serveweb-probe', () => ({
  fetchServerPage: (port: number, _timeout: number, _token: string, cb: (page: string | null) => void) => {
    probed.push(port);
    cb(pageByPort[port] ?? null);
  },
}));
const killed: number[] = [];
vi.mock('../src/main/prockill', () => ({
  killChildTree: async () => undefined,
  killTree: async (pid: number) => {
    killed.push(pid);
  },
}));
vi.mock('../src/main/serveweb-launch', () => ({
  chooseServerCommand: vi.fn(({ reclaimIdleHosts, directLaunchFailed }: { reclaimIdleHosts: boolean; directLaunchFailed: boolean }) =>
    reclaimIdleHosts && !directLaunchFailed
      ? { kind: 'direct', bin: DIRECT_BIN, args: ['--reconnection-grace-time', '60'], commit: 'c0ffee', graceSeconds: 60 }
      : { kind: 'serve-web', bin: '/code', args: ['serve-web'], graceSeconds: null },
  ),
}));

function licence(accepted: boolean, answer = accepted) {
  const state = { accepted };
  const ask = vi.fn(async () => {
    if (answer) state.accepted = true;
    return answer;
  });
  return { consent: { accepted: () => state.accepted, ask }, ask };
}

async function startServer(reclaimIdleHosts: boolean, consent = licence(true), askLicense = false) {
  vi.resetModules();
  spawned.length = 0;
  const serveweb = await import('../src/main/serveweb');
  serveweb.start(undefined, undefined, { reclaimIdleHosts, license: consent.consent, askLicense, stateFile: STATE_FILE });
  await vi.advanceTimersByTimeAsync(0);
  return serveweb;
}

function onPlatform(platform: NodeJS.Platform) {
  const real = Object.getOwnPropertyDescriptor(process, 'platform')!;
  Object.defineProperty(process, 'platform', { value: platform });
  vi.stubEnv('LOCALAPPDATA', 'C:\\Users\\someone\\AppData\\Local');
  for (const name of ['ProgramFiles', 'ProgramFiles(x86)']) vi.stubEnv(name, '');
  return () => {
    vi.unstubAllEnvs();
    Object.defineProperty(process, 'platform', real);
  };
}

beforeEach(() => {
  savedState = {};
  processRows = [];
  killed.length = 0;
  previousPorts.length = 0;
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('how the embedded server is started', () => {
  it('moves to another port and launches when a server that refuses our token holds the preferred one', async () => {
    probed.length = 0;
    pageByPort[9888] = 'other';
    const serveweb = await startServer(false);
    delete pageByPort[9888];
    expect(serveweb.status().port).toBe(9999);
    expect(spawned).toHaveLength(1);
  });

  it('launches the server binary directly and reports the grace time when idle reclaiming is on', async () => {
    const serveweb = await startServer(true);
    expect(spawned).toHaveLength(1);
    expect(spawned[0].bin).toBe(DIRECT_BIN);
    expect(spawned[0].args).toContain('--reconnection-grace-time');
    expect(serveweb.status().graceSeconds).toBe(60);
  });

  it('starts `code serve-web` and reports no grace time when idle reclaiming is off', async () => {
    const serveweb = await startServer(false);
    expect(spawned).toHaveLength(1);
    expect(spawned[0].bin).toBe('/code');
    expect(spawned[0].args).toEqual(['serve-web']);
    expect(serveweb.status().graceSeconds).toBeNull();
  });

  it('falls back to `code serve-web` and logs it when the direct server exits before it is ready', async () => {
    const serveweb = await startServer(true);
    spawned[0].child.emit('exit', 1);
    expect(spawned).toHaveLength(2);
    expect(spawned[1].bin).toBe('/code');
    expect(spawned[1].args).toEqual(['serve-web']);
    expect(serveweb.status().graceSeconds).toBeNull();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('starting "code serve-web" instead'));
  });

  it('never hands the server the variables code-server.cmd builds its arguments in', async () => {
    const inherited = { RESTVAR: ' --connection-token-file x', ROOT_DIR: 'C:\\old', INSPECT: '--inspect', _FIRST_ARG: '--x' };
    for (const [name, value] of Object.entries(inherited)) vi.stubEnv(name, value);
    try {
      await startServer(true);
    } finally {
      vi.unstubAllEnvs();
    }
    expect(spawned).toHaveLength(1);
    for (const name of Object.keys(inherited)) expect(spawned[0].env).not.toHaveProperty(name);
  });

  it('falls back to `code serve-web` and logs it when the direct server cannot be spawned', async () => {
    await startServer(true);
    spawned[0].child.emit('error', new Error('spawn ENOENT'));
    expect(spawned).toHaveLength(2);
    expect(spawned[1].args).toEqual(['serve-web']);
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('could not be started'));
  });
});

describe('the PATH the server gets', () => {
  async function startWithShell(answer: Promise<{ out: string }>) {
    vi.resetModules();
    spawned.length = 0;
    const { createShellPath, useShellPath } = await import('../src/main/shell-path');
    useShellPath(createShellPath({ platform: 'darwin', env: {} }, () => answer));
    const serveweb = await import('../src/main/serveweb');
    serveweb.start(undefined, undefined, { reclaimIdleHosts: false, license: licence(true).consent, askLicense: false, stateFile: STATE_FILE });
    await vi.advanceTimersByTimeAsync(0);
    return serveweb;
  }

  function deferredAnswer() {
    let release: () => void = () => {};
    const answer = new Promise<{ out: string }>((resolve) => (release = () => resolve({ out: '__LANTERN_PATH__/nvm/bin__LANTERN_PATH__' })));
    return { answer, release };
  }

  it.skipIf(process.platform === 'win32')('waits for the shell and then carries its folders', async () => {
    const { answer, release } = deferredAnswer();
    await startWithShell(answer);
    expect(spawned).toHaveLength(0);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(spawned).toHaveLength(1);
    expect(spawned[0].env?.PATH?.split(':')[0]).toBe('/nvm/bin');
  });

  it('starts nothing when the server was recycled while the shell was still answering', async () => {
    const { answer, release } = deferredAnswer();
    const serveweb = await startWithShell(answer);
    serveweb.recycle();
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(spawned).toHaveLength(0);
  });
});

describe('keeping the editor on one address across restarts', () => {
  it('saves the fallback port and starts the next run on it, so the editor keeps what the user answered there', async () => {
    pageByPort[9888] = 'other';
    await startServer(false);
    expect(savedState.fallbackPort).toBe(9999);
    const next = await startServer(false);
    delete pageByPort[9888];
    expect(previousPorts.at(-1)).toBe(9999);
    expect(next.status().port).toBe(9999);
  });

  it('on Windows stops the server an earlier run left behind before it looks at the port', async () => {
    const restore = onPlatform('win32');
    try {
      savedState = { serverTree: [{ pid: 11, started: '100' }, { pid: 12, started: '200' }] };
      processRows = [
        { pid: 11, ppid: 1, started: '100' },
        { pid: 12, ppid: 11, started: '999' },
      ];
      await startServer(false);
    } finally {
      restore();
    }
    expect(killed).toEqual([11]);
    expect(savedState.serverTree).toEqual([]);
  });

  it('leaves recorded processes alone on macOS and Linux, where the port owner is found directly', async () => {
    const restore = onPlatform('darwin');
    try {
      savedState = { serverTree: [{ pid: 11, started: '100' }] };
      processRows = [{ pid: 11, ppid: 1, started: '100' }];
      await startServer(false);
    } finally {
      restore();
    }
    expect(killed).toEqual([]);
  });

  it('on Windows records the running server tree once the editor is ready', async () => {
    const restore = onPlatform('win32');
    let serveweb: typeof import('../src/main/serveweb');
    try {
      processRows = [
        { pid: SERVER_PID, ppid: 1, started: '100' },
        { pid: 5000, ppid: SERVER_PID, started: '101' },
        { pid: 6000, ppid: 1, started: '102' },
      ];
      serveweb = await startServer(false);
      pageByPort[9999] = 'workbench';
      await vi.advanceTimersByTimeAsync(1000);
      expect(serveweb.status().ready).toBe(true);
    } finally {
      delete pageByPort[9999];
      restore();
    }
    expect(savedState.serverTree).toEqual([
      { pid: SERVER_PID, started: '100' },
      { pid: 5000, started: '101' },
    ]);
  });
});

describe('the VS Code server licence', () => {
  it('starts nothing and asks nothing when the licence is not accepted and the start is not an open', async () => {
    const consent = licence(false);
    const serveweb = await startServer(true, consent, false);
    expect(spawned).toHaveLength(0);
    expect(consent.ask).not.toHaveBeenCalled();
    expect(serveweb.status().phase).toBe('');
  });

  it('asks on an open, and launches once the user accepts', async () => {
    const consent = licence(false, true);
    await startServer(false, consent, true);
    expect(consent.ask).toHaveBeenCalledTimes(1);
    expect(spawned).toHaveLength(1);
  });

  it('declining leaves the editor off with an error that Retry can recover from', async () => {
    const consent = licence(false, false);
    const serveweb = await startServer(false, consent, true);
    expect(spawned).toHaveLength(0);
    expect(serveweb.status().phase).toBe('error');
    consent.ask.mockImplementation(async () => {
      consent.consent.accepted = () => true;
      return true;
    });
    serveweb.recycle();
    serveweb.start(undefined, undefined, { reclaimIdleHosts: false, license: consent.consent, askLicense: true, stateFile: STATE_FILE });
    await vi.advanceTimersByTimeAsync(0);
    expect(spawned).toHaveLength(1);
  });
});

describe('the licence is asked for when the editor is first needed, not when the app opens', () => {
  async function launcher(consent: ReturnType<typeof licence>) {
    vi.resetModules();
    spawned.length = 0;
    const serveweb = await import('../src/main/serveweb');
    const { createEditorDemand } = await import('../src/main/editor-demand');
    const demand = createEditorDemand((askLicense) =>
      serveweb.start(undefined, undefined, { reclaimIdleHosts: false, license: consent.consent, askLicense, stateFile: STATE_FILE }),
    );
    return { serveweb, demand };
  }

  it('neither asks nor spawns while the workspace scans, however often, until the editor is needed', async () => {
    const consent = licence(false, true);
    const { demand } = await launcher(consent);
    demand.keepWarm();
    demand.keepWarm();
    await vi.advanceTimersByTimeAsync(0);
    expect(consent.ask).not.toHaveBeenCalled();
    expect(spawned).toHaveLength(0);

    demand.request();
    await vi.advanceTimersByTimeAsync(0);
    expect(consent.ask).toHaveBeenCalledTimes(1);
    expect(spawned).toHaveLength(1);
  });

  it('starts an already accepted server on the first need and not before', async () => {
    const consent = licence(true);
    const { demand } = await launcher(consent);
    demand.keepWarm();
    await vi.advanceTimersByTimeAsync(0);
    expect(spawned).toHaveLength(0);
    demand.request();
    await vi.advanceTimersByTimeAsync(0);
    expect(consent.ask).not.toHaveBeenCalled();
    expect(spawned).toHaveLength(1);
  });

  it('spawns nothing after a decline, and the scan does not ask again', async () => {
    const consent = licence(false, false);
    const { demand, serveweb } = await launcher(consent);
    demand.request();
    await vi.advanceTimersByTimeAsync(0);
    expect(spawned).toHaveLength(0);
    expect(serveweb.status().phase).toBe('error');
    demand.keepWarm();
    await vi.advanceTimersByTimeAsync(0);
    expect(consent.ask).toHaveBeenCalledTimes(1);
    expect(spawned).toHaveLength(0);
  });
});
