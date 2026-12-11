import fs from 'node:fs';
import path from 'node:path';

export interface ServerProc {
  pid: number;
  started: string;
}

export interface ServerState {
  fallbackPort?: number;
  serverTree?: ServerProc[];
}

const MAX_PORT = 65535;

const isPort = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0 && (value as number) <= MAX_PORT;

function isServerProc(value: unknown): value is ServerProc {
  const proc = value as ServerProc;
  return typeof value === 'object' && value !== null && Number.isInteger(proc.pid) && proc.pid > 0 && typeof proc.started === 'string';
}

export function parseServerState(text: string): ServerState {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {};
  }
  if (typeof raw !== 'object' || raw === null) return {};
  const { fallbackPort, serverTree } = raw as Record<string, unknown>;
  const state: ServerState = {};
  if (isPort(fallbackPort)) state.fallbackPort = fallbackPort;
  if (Array.isArray(serverTree)) state.serverTree = serverTree.filter(isServerProc);
  return state;
}

export function readServerState(file: string): ServerState {
  try {
    return parseServerState(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

export function updateServerState(file: string, patch: ServerState): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify({ ...readServerState(file), ...patch }, null, 2)}\n`);
  } catch {}
}
