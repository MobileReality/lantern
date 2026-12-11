import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseServerState, readServerState, updateServerState } from '../src/main/serveweb-state';

describe('parseServerState', () => {
  it('keeps a valid port and server tree', () => {
    expect(parseServerState('{"fallbackPort":60268,"serverTree":[{"pid":7,"started":"1"}]}')).toEqual({
      fallbackPort: 60268,
      serverTree: [{ pid: 7, started: '1' }],
    });
  });

  it('drops values it cannot trust instead of failing', () => {
    expect(parseServerState('not json')).toEqual({});
    expect(parseServerState('null')).toEqual({});
    expect(parseServerState('{"fallbackPort":70000}')).toEqual({});
    expect(parseServerState('{"fallbackPort":"9890"}')).toEqual({});
    expect(parseServerState('{"serverTree":[{"pid":0,"started":"1"},{"pid":3},{"pid":4,"started":"2"}]}')).toEqual({
      serverTree: [{ pid: 4, started: '2' }],
    });
  });
});

describe('the state file', () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-state-'));
    file = path.join(dir, 'nested', 'editor-server.json');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('reads as empty before anything was saved', () => {
    expect(readServerState(file)).toEqual({});
  });

  it('keeps the other value when one is updated', () => {
    updateServerState(file, { fallbackPort: 60268 });
    updateServerState(file, { serverTree: [{ pid: 7, started: '1' }] });
    expect(readServerState(file)).toEqual({ fallbackPort: 60268, serverTree: [{ pid: 7, started: '1' }] });
    updateServerState(file, { serverTree: [] });
    expect(readServerState(file)).toEqual({ fallbackPort: 60268, serverTree: [] });
  });
});
