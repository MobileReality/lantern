import { posix, win32 } from 'node:path';

export const RECONNECTION_GRACE_SECONDS = 60;

const LOOPBACK = '127.0.0.1';
const COMMIT_PATTERN = /^[0-9a-f]{40}$/;
const PRODUCT_FILE = 'product.json';
const WINDOWS_APP_DIR = ['resources', 'app'];
const WINDOWS_CLI_TARGET = /"%~dp0\.\.\\(?:([^\\"]+)\\)?resources\\app\\out\\cli\.js"/;
const SERVE_WEB_STORE = ['cli', 'serve-web'];
const SERVER_BIN = ['bin', 'code-server'];
const WINDOWS_SERVER_BIN = ['bin', 'code-server.cmd'];
const LICENSE_FLAG = '--accept-server-license-terms';
const NO_WORKSPACE_TRUST_FLAG = '--disable-workspace-trust';

export interface ServerDirs {
  data: string;
  extensions: string;
  user: string;
}

export interface LaunchFs {
  realpath(file: string): string;
  readText(file: string): string | null;
  isExecutable(file: string): boolean;
}

export interface DirectLaunchRequest {
  codeBin: string;
  port: number;
  token: string;
  licenseAccepted: boolean;
  home: string;
  platform: NodeJS.Platform;
  dirs: ServerDirs;
  fs: LaunchFs;
}

export type DirectLaunch =
  | { ok: true; bin: string; args: string[]; commit: string; graceSeconds: number | null }
  | { ok: false; reason: string };

type Install = { ok: true; bin: string; commit: string } | { ok: false; reason: string };

const pathFor = (platform: NodeJS.Platform) => (platform === 'win32' ? win32 : posix);

export function serveWebArgs(port: number, token: string, licenseAccepted: boolean): string[] {
  return ['serve-web', '--port', String(port), '--connection-token', token, ...(licenseAccepted ? [LICENSE_FLAG] : [])];
}

// The web workbench keeps its settings in browser storage, so security.workspace.trust.enabled in the
// server's settings.json is never read; only this flag keeps Claude Code out of Restricted Mode.
export function directServerArgs(port: number, token: string, dirs: ServerDirs, licenseAccepted: boolean, graceSeconds: number | null = RECONNECTION_GRACE_SECONDS): string[] {
  return [
    '--host',
    LOOPBACK,
    '--port',
    String(port),
    '--connection-token',
    token,
    ...(licenseAccepted ? [LICENSE_FLAG] : []),
    '--server-data-dir',
    dirs.data,
    '--user-data-dir',
    dirs.user,
    '--extensions-dir',
    dirs.extensions,
    ...(graceSeconds === null ? [] : ['--reconnection-grace-time', String(graceSeconds)]),
    NO_WORKSPACE_TRUST_FLAG,
  ];
}

// bin\code.cmd starts "%~dp0..\<version folder>\resources\app\out\cli.js"; older installs have no version folder.
function windowsProductFile(fs: LaunchFs, codeCmd: string): string {
  const root = win32.dirname(win32.dirname(codeCmd));
  const versionFolder = WINDOWS_CLI_TARGET.exec(fs.readText(codeCmd) ?? '')?.[1] ?? '';
  return win32.join(root, versionFolder, ...WINDOWS_APP_DIR, PRODUCT_FILE);
}

function productFileOf(fs: LaunchFs, codeBin: string, platform: NodeJS.Platform): string {
  const resolved = fs.realpath(codeBin);
  if (platform === 'win32') return windowsProductFile(fs, resolved);
  return posix.join(posix.dirname(posix.dirname(resolved)), PRODUCT_FILE);
}

function readProduct(fs: LaunchFs, codeBin: string, platform: NodeJS.Platform): { commit: unknown; dataFolderName: unknown } | string {
  let productFile: string;
  try {
    productFile = productFileOf(fs, codeBin, platform);
  } catch {
    return `cannot resolve ${codeBin}`;
  }
  const text = fs.readText(productFile);
  if (text === null) return `cannot read ${productFile}`;
  try {
    const product = JSON.parse(text);
    return { commit: product?.commit, dataFolderName: product?.dataFolderName };
  } catch {
    return `${productFile} is not valid JSON`;
  }
}

function isFolderName(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !/[\\/]/.test(value) && value !== '.' && value !== '..';
}

// `code serve-web` downloads the server build that matches its own commit into
// <dataFolderName>/cli/serve-web/<commit>. Only that exact build is ever launched directly, so
// a VS Code update (build not downloaded yet) falls back to serve-web, which fetches it.
export function locateServerInstall(request: Pick<DirectLaunchRequest, 'codeBin' | 'home' | 'platform' | 'fs'>): Install {
  const product = readProduct(request.fs, request.codeBin, request.platform);
  if (typeof product === 'string') return { ok: false, reason: product };
  const { commit, dataFolderName } = product;
  if (typeof commit !== 'string' || !COMMIT_PATTERN.test(commit)) return { ok: false, reason: 'the VS Code CLI reports no build commit' };
  if (!isFolderName(dataFolderName)) return { ok: false, reason: 'the VS Code CLI reports no data folder name' };
  const serverBin = request.platform === 'win32' ? WINDOWS_SERVER_BIN : SERVER_BIN;
  const bin = pathFor(request.platform).join(request.home, dataFolderName, ...SERVE_WEB_STORE, commit, ...serverBin);
  if (!request.fs.isExecutable(bin)) return { ok: false, reason: `server build ${commit} is not installed at ${bin}` };
  return { ok: true, bin, commit };
}

export function planDirectLaunch(request: DirectLaunchRequest, graceSeconds: number | null = RECONNECTION_GRACE_SECONDS): DirectLaunch {
  const install = locateServerInstall(request);
  if (!install.ok) return install;
  return {
    ok: true,
    bin: install.bin,
    commit: install.commit,
    args: directServerArgs(request.port, request.token, request.dirs, request.licenseAccepted, graceSeconds),
    graceSeconds,
  };
}

export interface ServerCommandRequest extends DirectLaunchRequest {
  reclaimIdleHosts: boolean;
  directLaunchFailed: boolean;
}

export type ServerCommand =
  | { kind: 'direct'; bin: string; args: string[]; commit: string; graceSeconds: number | null }
  | { kind: 'serve-web'; bin: string; args: string[]; graceSeconds: null; warning?: string };

// `code serve-web` cannot forward --disable-workspace-trust. On Windows the port often moves (a leftover
// server holds 9888), which empties the browser storage that remembers a trusted folder, so the direct
// launch is the default there; it keeps the server's own grace time unless idle tabs are reclaimed.
export function chooseServerCommand(request: ServerCommandRequest): ServerCommand {
  const serveWeb: ServerCommand = { kind: 'serve-web', bin: request.codeBin, args: serveWebArgs(request.port, request.token, request.licenseAccepted), graceSeconds: null };
  const wantsDirect = request.reclaimIdleHosts || request.platform === 'win32';
  if (!wantsDirect || request.directLaunchFailed) return serveWeb;
  const plan = planDirectLaunch(request, request.reclaimIdleHosts ? RECONNECTION_GRACE_SECONDS : null);
  if (!plan.ok) return { ...serveWeb, warning: plan.reason };
  return { kind: 'direct', bin: plan.bin, args: plan.args, commit: plan.commit, graceSeconds: plan.graceSeconds };
}
