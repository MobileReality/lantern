import { describe, expect, it, vi } from 'vitest';
import { parseProcStarts, serverTree, stillRunning, stopLeftoverServer, type ProcStart } from '../src/main/serveweb-leftover';

const ROWS: ProcStart[] = [
  { pid: 10, ppid: 1, started: '100' },
  { pid: 11, ppid: 10, started: '101' },
  { pid: 12, ppid: 11, started: '102' },
  { pid: 20, ppid: 1, started: '200' },
];

describe('parseProcStarts', () => {
  it('reads pid, parent pid and start time, and skips anything else', () => {
    expect(parseProcStarts('10 1 100\r\n\r\nWARNING: x\n 11 10 101 \n')).toEqual([
      { pid: 10, ppid: 1, started: '100' },
      { pid: 11, ppid: 10, started: '101' },
    ]);
  });
});

describe('serverTree', () => {
  it('records the server and everything under it, with start times', () => {
    expect(serverTree(ROWS, 10)).toEqual([
      { pid: 10, started: '100' },
      { pid: 11, started: '101' },
      { pid: 12, started: '102' },
    ]);
  });

  it('records nothing when the server is already gone', () => {
    expect(serverTree(ROWS, 99)).toEqual([]);
  });
});

describe('stillRunning', () => {
  it('keeps only recorded processes alive with the same start time, so a reused pid is never touched', () => {
    const recorded = [
      { pid: 10, started: '100' },
      { pid: 11, started: '555' },
      { pid: 30, started: '300' },
    ];
    expect(stillRunning(recorded, ROWS)).toEqual([10]);
  });
});

describe('stopLeftoverServer', () => {
  it('kills each leftover tree and says so', async () => {
    const kill = vi.fn(async () => undefined);
    const onKilling = vi.fn();
    const stopped = await stopLeftoverServer([{ pid: 11, started: '101' }], { processes: async () => ROWS, kill }, onKilling);
    expect(stopped).toEqual([11]);
    expect(kill).toHaveBeenCalledWith(11);
    expect(onKilling).toHaveBeenCalledOnce();
  });

  it('does not list processes or report anything when nothing was recorded or nothing survived', async () => {
    const processes = vi.fn(async () => ROWS);
    const kill = vi.fn(async () => undefined);
    const onKilling = vi.fn();
    expect(await stopLeftoverServer([], { processes, kill }, onKilling)).toEqual([]);
    expect(processes).not.toHaveBeenCalled();
    expect(await stopLeftoverServer([{ pid: 20, started: '999' }], { processes, kill }, onKilling)).toEqual([]);
    expect(kill).not.toHaveBeenCalled();
    expect(onKilling).not.toHaveBeenCalled();
  });
});
