import { execFile } from 'node:child_process';
import { descendantsOf } from './proctree';
import type { ServerProc } from './serveweb-state';

export interface ProcStart {
  pid: number;
  ppid: number;
  started: string;
}

export interface LeftoverDeps {
  processes: () => Promise<ProcStart[]>;
  kill: (pid: number) => Promise<void>;
}

const PROCESS_LIST = "Get-CimInstance Win32_Process | ForEach-Object { if ($_.CreationDate) { '{0} {1} {2}' -f $_.ProcessId, $_.ParentProcessId, $_.CreationDate.ToFileTimeUtc() } }";
const PROCESS_LINE = /^\s*(\d+)\s+(\d+)\s+(\d+)\s*$/;
const LIST_MAX_BUFFER = 8 * 1024 * 1024;

export function parseProcStarts(text: string): ProcStart[] {
  const rows: ProcStart[] = [];
  for (const line of text.split('\n')) {
    const m = line.match(PROCESS_LINE);
    if (m) rows.push({ pid: Number(m[1]), ppid: Number(m[2]), started: m[3] });
  }
  return rows;
}

export function windowsProcesses(): Promise<ProcStart[]> {
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PROCESS_LIST], { windowsHide: true, maxBuffer: LIST_MAX_BUFFER }, (err, out) =>
      resolve(err ? [] : parseProcStarts(String(out))),
    );
  });
}

export function serverTree(rows: ProcStart[], rootPid: number): ServerProc[] {
  const tree = rows.map((r) => ({ pid: r.pid, ppid: r.ppid, stat: '', command: '' }));
  const pids = new Set([rootPid, ...descendantsOf(tree, rootPid)]);
  return rows.filter((r) => pids.has(r.pid)).map(({ pid, started }) => ({ pid, started }));
}

export function stillRunning(recorded: ServerProc[], rows: ProcStart[]): number[] {
  const started = new Map(rows.map((r) => [r.pid, r.started]));
  return recorded.filter((p) => started.get(p.pid) === p.started).map((p) => p.pid);
}

export async function stopLeftoverServer(recorded: ServerProc[], deps: LeftoverDeps, onKilling: () => void): Promise<number[]> {
  if (!recorded.length) return [];
  const live = stillRunning(recorded, await deps.processes());
  if (!live.length) return [];
  onKilling();
  for (const pid of live) await deps.kill(pid);
  return live;
}
