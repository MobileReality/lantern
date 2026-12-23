// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SETTING_DEFAULTS } from '../src/shared/settings-registry';
import type { SettingsSnapshot, SettingsUpdateResult } from '../src/shared/settings-registry';

const DEFAULTS: SettingsSnapshot = { values: SETTING_DEFAULTS, modified: [], problems: [], writable: true };

const settingsUpdate = vi.fn<(key: string, value: unknown) => Promise<SettingsUpdateResult>>();
const keymapRecord = vi.fn();
let recorded: (chord: string) => void;
let runCommand: (id: string) => boolean;
let replaceSettings: (next: SettingsSnapshot, changed: readonly string[]) => void;

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"].km-modal');
const other = () => document.getElementById('other') as HTMLInputElement;
const search = () => dialog()!.querySelector<HTMLInputElement>('.st-search')!;
const change = (command: string) => dialog()!.querySelector<HTMLButtonElement>(`tr[data-command="${command}"] .km-change`)!;

function press(key: string, target: EventTarget = document.activeElement ?? document.body) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

function open() {
  other().focus();
  runCommand('settings.keymap');
  return dialog()!;
}

beforeAll(async () => {
  document.body.innerHTML = '<input id="other">';
  window.ccmws = {
    settingsUpdate,
    settingsOpenFile: vi.fn().mockResolvedValue(''),
    keymapRecord,
    onKeyRecorded: (cb: (chord: string) => void) => (recorded = cb),
    cliStatus: vi.fn().mockResolvedValue(null),
    rtkStatus: vi.fn().mockResolvedValue({ found: false, path: null, version: null, edition: null, hookFound: false, hookFiles: [], reason: 'not-installed' }),
  } as unknown as Window['ccmws'];
  ({ replaceSettings } = await import('../src/renderer/lib/settings-state'));
  await import('../src/renderer/features/settings');
  await import('../src/renderer/features/keymap');
  ({ runCommand } = await import('../src/renderer/commands'));
});

afterEach(() => {
  dialog()?.querySelector<HTMLButtonElement>('.modal-close')!.click();
  document.querySelector<HTMLButtonElement>('.st-modal .modal-close')?.click();
  replaceSettings(DEFAULTS, []);
  settingsUpdate.mockReset();
  keymapRecord.mockReset();
});

describe('Keyboard shortcuts dialog', () => {
  it('opens a labelled dialog listing the commands, search focused', () => {
    const modal = open();
    expect(modal.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(modal.getAttribute('aria-labelledby')!)!.textContent).toBe('Keyboard shortcuts');
    expect(modal.querySelector('tr[data-command="settings.keymap"]')).not.toBeNull();
    expect(document.activeElement).toBe(search());
  });

  it('closes on Escape and restores focus, and a second open refocuses the search', () => {
    open();
    other().focus();
    runCommand('settings.keymap');
    expect(document.querySelectorAll('.km-modal')).toHaveLength(1);
    expect(document.activeElement).toBe(search());
    press('Escape');
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(other());
  });

  it('opens from the Settings dialog in its place', () => {
    runCommand('settings.open');
    document.querySelector<HTMLButtonElement>('.st-row[data-key="keymap.bindings"] .st-edit')!.click();
    expect(document.querySelector('.st-modal')).toBeNull();
    expect(dialog()).not.toBeNull();
  });

  it('saves a recorded chord through the settings bridge and leaves Escape to main while recording', async () => {
    settingsUpdate.mockResolvedValue({ ok: true, change: { changed: [], snapshot: DEFAULTS } } as unknown as SettingsUpdateResult);
    open();
    change('lantern.open').click();
    expect(keymapRecord).toHaveBeenCalledWith(true);
    press('Escape');
    expect(dialog()).not.toBeNull();
    recorded('mod+r');
    expect(keymapRecord).toHaveBeenLastCalledWith(false);
    await vi.waitFor(() =>
      expect(settingsUpdate).toHaveBeenCalledWith('keymap.bindings', [
        { key: 'mod+shift+l', command: '-lantern.open' },
        { key: 'mod+r', command: 'lantern.open' },
      ]),
    );
  });

  it('shows a failed save in the status line', async () => {
    settingsUpdate.mockResolvedValue({ ok: false, error: 'disk full' });
    open();
    change('lantern.open').click();
    recorded('mod+r');
    await vi.waitFor(() => expect(dialog()!.querySelector('.st-status')!.textContent).toBe("Couldn't save: disk full"));
  });

  it('stops recording when closed', () => {
    open();
    change('lantern.open').click();
    dialog()!.querySelector<HTMLButtonElement>('.modal-close')!.click();
    expect(keymapRecord).toHaveBeenLastCalledWith(false);
  });
});
