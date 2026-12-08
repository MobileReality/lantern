import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { extensionsPath, loadExtensionsPanel, readExtensions, readSkillLinker, saveRecordMode } from '../src/main/extensions';
import { registerExtensionsIpc } from '../src/main/extensions-ipc';
import { readRecordMode } from '../skills/lantern-sync/scripts/record-mode.mjs';

let home: string;

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dl-record-')));
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

const stored = () => JSON.parse(fs.readFileSync(extensionsPath(home), 'utf8'));
const seed = (data: unknown) => {
  fs.mkdirSync(path.dirname(extensionsPath(home)), { recursive: true });
  fs.writeFileSync(extensionsPath(home), JSON.stringify(data));
};

describe('the pull request record setting in the app', () => {
  it('shows flow when nothing is stored, with every mode to pick from, and writes nothing', () => {
    const panel = loadExtensionsPanel([], home);
    expect(panel.recordMode).toBe('flow');
    expect(panel.recordModes).toEqual(['flow', 'ledger', 'both']);
    expect(panel.recordModeProblem).toBeNull();
    expect(panel.recordModeShown).toBe(false);
    expect(fs.existsSync(extensionsPath(home))).toBe(false);
  });

  it.each(['ledger', 'both', 'flow'])('saves %s where the skills read it, keeping the other settings', (mode) => {
    seed({ delegate: ['alpha'], skillLinker: '/opt/linker' });
    const panel = saveRecordMode(mode, [], home);
    expect(panel.error).toBeNull();
    expect(panel.recordMode).toBe(mode);
    expect(stored().record).toBe(mode);
    expect(readRecordMode({ home, env: {} })).toBe(mode);
    expect(readExtensions(home).delegate).toEqual(['alpha']);
    expect(readSkillLinker(home)).toBe('/opt/linker');
    expect(loadExtensionsPanel([], home).recordMode).toBe(mode);
  });

  it('refuses an unknown value and leaves the file alone', () => {
    seed({ record: 'ledger' });
    const panel = saveRecordMode('ledgers', [], home);
    expect(panel.error).toMatch(/must be one of flow, ledger, both, not ledgers/);
    expect(stored().record).toBe('ledger');
    expect(panel.recordMode).toBe('ledger');
  });

  it('names a damaged stored value instead of showing a default', () => {
    seed({ record: 'sideways' });
    const panel = loadExtensionsPanel([], home);
    expect(panel.recordMode).toBeNull();
    expect(panel.recordModeProblem).toMatch(/"record" is "sideways"/);
    expect(saveRecordMode('both', [], home).recordMode).toBe('both');
  });

  it('is saved through its own IPC channel', async () => {
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
    registerExtensionsIpc({ handle: (channel, handler) => handlers.set(channel, handler), fromWorkspace: (fn) => fn, installedFor: () => [], reinstallFor: () => null, syncPermissionsFor: () => null, pickList: async () => null, home });
    const panel = (await handlers.get('extensions:recordMode')?.({}, { project: null, value: 'ledger' })) as { recordMode: string };
    expect(panel.recordMode).toBe('ledger');
    expect(stored().record).toBe('ledger');
  });
});
