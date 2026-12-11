import { describe, expect, it } from 'vitest';
import {
  RECONNECTION_GRACE_SECONDS,
  chooseServerCommand,
  directServerArgs,
  locateServerInstall,
  serveWebArgs,
  type LaunchFs,
  type ServerCommandRequest,
} from '../src/main/serveweb-launch';

const COMMIT = '6d62b1d5dace93a33b3a6d3eca1317bd5e15bcb1';
const HOME = '/Users/me';
const APP = '/Applications/Visual Studio Code.app/Contents/Resources/app';
const CODE_BIN = `${APP}/bin/code`;
const MISSING_ROOT = '/nowhere';
const SERVER_BIN =`${HOME}/.vscode/cli/serve-web/${COMMIT}/bin/code-server`;
const TOKEN = 'a1b2c3';
const DIRS = { data: `${HOME}/.vscode-server`, extensions: `${HOME}/.vscode-server/extensions`, user: `${HOME}/.vscode-server/data` };

interface FakeDisk {
  links?: Record<string, string>;
  files?: Record<string, string>;
  executable?: string[];
}

function fakeFs({ links = {}, files = {}, executable = [] }: FakeDisk): LaunchFs {
  return {
    realpath: (file) => {
      if (file.startsWith(MISSING_ROOT)) throw new Error(`ENOENT ${file}`);
      return links[file] ?? file;
    },
    readText: (file) => files[file] ?? null,
    isExecutable: (file) => executable.includes(file),
  };
}

const product = (extra: Record<string, unknown> = {}) => JSON.stringify({ commit: COMMIT, dataFolderName: '.vscode', ...extra });
const installed = (): FakeDisk => ({ files: { [`${APP}/product.json`]: product() }, executable: [SERVER_BIN] });

function request(disk: FakeDisk, extra: Partial<ServerCommandRequest> = {}): ServerCommandRequest {
  return {
    codeBin: CODE_BIN,
    port: 9888,
    token: TOKEN,
    licenseAccepted: true,
    home: HOME,
    platform: 'darwin',
    dirs: DIRS,
    fs: fakeFs(disk),
    reclaimIdleHosts: true,
    directLaunchFailed: false,
    ...extra,
  };
}

const WIN_HOME = 'C:\\Users\\me';
const WIN_ROOT = 'C:\\Users\\me\\AppData\\Local\\Programs\\Microsoft VS Code';
const WIN_CODE_BIN = `${WIN_ROOT}\\bin\\code.cmd`;
const WIN_VERSION_FOLDER = '6d62b1d5da';
const WIN_SERVER_BIN = `${WIN_HOME}\\.vscode\\cli\\serve-web\\${COMMIT}\\bin\\code-server.cmd`;

const codeCmd = (folder: string) =>
  ['@echo off', 'setlocal', 'set ELECTRON_RUN_AS_NODE=1', `"%~dp0..\\Code.exe" "%~dp0..\\${folder ? `${folder}\\` : ''}resources\\app\\out\\cli.js" %*`, 'endlocal'].join('\r\n');

const windowsInstalled = (): FakeDisk => ({
  files: {
    [WIN_CODE_BIN]: codeCmd(WIN_VERSION_FOLDER),
    [`${WIN_ROOT}\\${WIN_VERSION_FOLDER}\\resources\\app\\product.json`]: product(),
  },
  executable: [WIN_SERVER_BIN],
});

const windowsRequest = (disk: FakeDisk, extra: Partial<ServerCommandRequest> = {}) =>
  request(disk, { codeBin: WIN_CODE_BIN, home: WIN_HOME, platform: 'win32', ...extra });

describe('serveWebArgs', () => {
  it('is the unchanged `code serve-web` argument list', () => {
    expect(serveWebArgs(9890, TOKEN, true)).toEqual(['serve-web', '--port', '9890', '--connection-token', TOKEN, '--accept-server-license-terms']);
  });

  it('never accepts the server licence before the user consented', () => {
    expect(serveWebArgs(9890, TOKEN, false)).not.toContain('--accept-server-license-terms');
  });
});

describe('directServerArgs', () => {
  it('binds loopback with the connection token and carries the reconnection grace time and the same stores', () => {
    const args = directServerArgs(9890, TOKEN, DIRS, true);
    expect(args).toEqual([
      '--host', '127.0.0.1',
      '--port', '9890',
      '--connection-token', TOKEN,
      '--accept-server-license-terms',
      '--server-data-dir', DIRS.data,
      '--user-data-dir', DIRS.user,
      '--extensions-dir', DIRS.extensions,
      '--reconnection-grace-time', String(RECONNECTION_GRACE_SECONDS),
      '--disable-workspace-trust',
    ]);
  });

  it('leaves the reconnection grace time to the server when none is given', () => {
    const args = directServerArgs(9890, TOKEN, DIRS, true, null);
    expect(args).not.toContain('--reconnection-grace-time');
    expect(args).toContain('--disable-workspace-trust');
  });

  it('never accepts the server licence before the user consented', () => {
    expect(directServerArgs(9890, TOKEN, DIRS, false)).not.toContain('--accept-server-license-terms');
  });

});

describe('locateServerInstall', () => {
  it('finds the server build that matches the CLI commit', () => {
    expect(locateServerInstall(request(installed()))).toEqual({ ok: true, bin: SERVER_BIN, commit: COMMIT });
  });

  it('follows a symlinked `code` to the app that owns product.json', () => {
    const disk = installed();
    disk.links = { '/usr/local/bin/code': CODE_BIN };
    expect(locateServerInstall(request(disk, { codeBin: '/usr/local/bin/code' })).ok).toBe(true);
  });

  it('uses the data folder the CLI names, as Insiders does', () => {
    const disk: FakeDisk = {
      files: { [`${APP}/product.json`]: product({ dataFolderName: '.vscode-insiders' }) },
      executable: [`${HOME}/.vscode-insiders/cli/serve-web/${COMMIT}/bin/code-server`],
    };
    expect(locateServerInstall(request(disk))).toMatchObject({ ok: true });
  });

  it('refuses when that build is not downloaded yet', () => {
    const result = locateServerInstall(request({ files: { [`${APP}/product.json`]: product() } }));
    expect(result).toMatchObject({ ok: false });
    expect(result.ok === false && result.reason).toContain('not installed');
  });

  it('finds the Windows server build through the versioned folder code.cmd starts', () => {
    expect(locateServerInstall(windowsRequest(windowsInstalled()))).toEqual({ ok: true, bin: WIN_SERVER_BIN, commit: COMMIT });
  });

  it('reads product.json from resources\\app on a Windows install without a versioned folder', () => {
    const disk: FakeDisk = {
      files: { [WIN_CODE_BIN]: codeCmd(''), [`${WIN_ROOT}\\resources\\app\\product.json`]: product() },
      executable: [WIN_SERVER_BIN],
    };
    expect(locateServerInstall(windowsRequest(disk))).toMatchObject({ ok: true, bin: WIN_SERVER_BIN });
  });

  it('refuses on Windows when that build is not downloaded yet', () => {
    const disk = windowsInstalled();
    disk.executable = [];
    expect(locateServerInstall(windowsRequest(disk))).toMatchObject({ ok: false });
  });

  it.each([
    ['product.json is missing', {}],
    ['product.json is not JSON', { files: { [`${APP}/product.json`]: '{' } }],
    ['the commit is missing', { files: { [`${APP}/product.json`]: JSON.stringify({ dataFolderName: '.vscode' }) } }],
    ['the commit is not a hash', { files: { [`${APP}/product.json`]: JSON.stringify({ commit: '../../etc', dataFolderName: '.vscode' }) } }],
    ['the data folder is a path', { files: { [`${APP}/product.json`]: JSON.stringify({ commit: COMMIT, dataFolderName: '../x' }) } }],
  ] as [string, FakeDisk][])('refuses when %s', (_label, disk) => {
    expect(locateServerInstall(request({ ...disk, executable: [SERVER_BIN] })).ok).toBe(false);
  });

  it('refuses when the CLI path cannot be resolved', () => {
    expect(locateServerInstall(request(installed(), { codeBin: `${MISSING_ROOT}/code` })).ok).toBe(false);
  });
});

describe('chooseServerCommand', () => {
  it('launches the server binary directly with the grace time when idle reclaiming is on and the build is installed', () => {
    const command = chooseServerCommand(request(installed()));
    expect(command).toMatchObject({ kind: 'direct', bin: SERVER_BIN, commit: COMMIT, graceSeconds: RECONNECTION_GRACE_SECONDS });
    expect(command.args).toEqual(directServerArgs(9888, TOKEN, DIRS, true));
    expect(command.args).toContain('--reconnection-grace-time');
  });

  it('starts `code serve-web` exactly as before when idle reclaiming is off', () => {
    const command = chooseServerCommand(request(installed(), { reclaimIdleHosts: false }));
    expect(command).toEqual({ kind: 'serve-web', bin: CODE_BIN, args: serveWebArgs(9888, TOKEN, true), graceSeconds: null });
  });

  it('falls back to `code serve-web` with a warning when the build is not installed', () => {
    const command = chooseServerCommand(request({ files: { [`${APP}/product.json`]: product() } }));
    expect(command).toMatchObject({ kind: 'serve-web', bin: CODE_BIN, args: serveWebArgs(9888, TOKEN, true), graceSeconds: null });
    expect(command.kind === 'serve-web' && command.warning).toContain('not installed');
    expect(command.args).not.toContain('--reconnection-grace-time');
  });

  it('launches directly on Windows with workspace trust off, even when idle reclaiming is off', () => {
    const command = chooseServerCommand(windowsRequest(windowsInstalled(), { reclaimIdleHosts: false }));
    expect(command).toMatchObject({ kind: 'direct', bin: WIN_SERVER_BIN, commit: COMMIT, graceSeconds: null });
    expect(command.args).toContain('--disable-workspace-trust');
    expect(command.args).not.toContain('--reconnection-grace-time');
  });

  it('keeps the grace time on Windows when idle reclaiming is on', () => {
    const command = chooseServerCommand(windowsRequest(windowsInstalled()));
    expect(command).toMatchObject({ kind: 'direct', graceSeconds: RECONNECTION_GRACE_SECONDS });
    expect(command.args).toContain('--reconnection-grace-time');
  });

  it('falls back to `code serve-web` on Windows with a warning when the build is not installed', () => {
    const disk = windowsInstalled();
    disk.executable = [];
    const command = chooseServerCommand(windowsRequest(disk, { reclaimIdleHosts: false }));
    expect(command).toMatchObject({ kind: 'serve-web', bin: WIN_CODE_BIN, graceSeconds: null });
    expect(command.kind === 'serve-web' && command.warning).toContain('not installed');
  });

  it('stays on `code serve-web` on Windows after a direct launch failed', () => {
    const command = chooseServerCommand(windowsRequest(windowsInstalled(), { directLaunchFailed: true }));
    expect(command).toMatchObject({ kind: 'serve-web', bin: WIN_CODE_BIN });
  });

  it('stays on `code serve-web` after a direct launch failed, without repeating the warning', () => {
    const command = chooseServerCommand(request(installed(), { directLaunchFailed: true }));
    expect(command).toEqual({ kind: 'serve-web', bin: CODE_BIN, args: serveWebArgs(9888, TOKEN, true), graceSeconds: null });
  });

  it('passes the chosen port through', () => {
    expect(chooseServerCommand(request(installed(), { port: 9901 })).args).toContain('9901');
  });

  it('carries no licence flag on either route while the licence is not accepted', () => {
    for (const reclaimIdleHosts of [true, false]) {
      const command = chooseServerCommand(request(installed(), { reclaimIdleHosts, licenseAccepted: false }));
      expect(command.args).not.toContain('--accept-server-license-terms');
    }
  });
});
