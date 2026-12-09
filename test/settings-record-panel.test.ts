// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionsPanel } from '../src/main/extensions';
import { SETTING_DEFAULTS } from '../src/shared/settings-registry';
import type { SettingsSnapshot } from '../src/shared/settings-registry';
import { app } from '../src/renderer/state';

type Mode = 'flow' | 'ledger' | 'both';

const DEFAULTS: SettingsSnapshot = { values: SETTING_DEFAULTS, modified: [], problems: [], writable: true };

function panel({ mode = 'flow' as Mode | null, problem = null as string | null, error = null as string | null } = {}): ExtensionsPanel {
  return { recordMode: mode, recordModes: ['flow', 'ledger', 'both'], recordModeProblem: problem, error } as ExtensionsPanel;
}

let current: ExtensionsPanel;
const extensionsLoad = vi.fn(async () => current);
const extensionsRecordMode = vi.fn(async (_project: string | null, value: Mode) => {
  current = panel({ mode: value });
  return current;
});
let runCommand: (id: string) => boolean;
let replaceSettings: (next: SettingsSnapshot, changed: readonly never[]) => void;

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"].st-modal')!;
const section = () => dialog().querySelector<HTMLElement>('.st-panel[data-panel="pr-record"]');
const choices = () => [...dialog().querySelectorAll<HTMLInputElement>('[data-panel="pr-record"] input[type="radio"]')];
const labels = () => [...dialog().querySelectorAll('[data-panel="pr-record"] .st-record-label')].map((node) => node.textContent);
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

async function open() {
  runCommand('settings.open');
  await settled();
}

beforeEach(async () => {
  document.body.innerHTML = '';
  app.activeKey = '/p';
  current = panel();
  extensionsLoad.mockClear();
  extensionsRecordMode.mockClear();
  window.ccmws = {
    settingsUpdate: vi.fn(),
    settingsOpenFile: vi.fn(),
    cliStatus: vi.fn().mockResolvedValue(null),
    rtkStatus: vi.fn().mockResolvedValue({ found: false, path: null, version: null, edition: null, hookFound: false, hookFiles: [], reason: 'not-installed' }),
    extensionsLoad,
    extensionsRecordMode,
  } as unknown as Window['ccmws'];
  ({ replaceSettings } = await import('../src/renderer/lib/settings-state'));
  await import('../src/renderer/features/settings');
  ({ runCommand } = await import('../src/renderer/commands'));
});

afterEach(() => {
  document.querySelector<HTMLButtonElement>('.modal-close')?.click();
  replaceSettings(DEFAULTS, []);
});

describe('the pull request review section of Settings', () => {
  it('offers Guided PR Review, Ledger PR Review and Both under its own title, with the stored one chosen', async () => {
    current = panel({ mode: 'ledger' });
    await open();
    expect(extensionsLoad).toHaveBeenCalledWith('/p');
    expect(section()?.querySelector('.st-group')?.textContent).toBe('Pull request review');
    expect(labels()).toEqual(['Guided PR Review', 'Ledger PR Review', 'Both']);
    expect(choices().map((radio) => radio.value)).toEqual(['flow', 'ledger', 'both']);
    expect(choices().filter((radio) => radio.checked).map((radio) => radio.value)).toEqual(['ledger']);
  });

  it.each(['flow', 'ledger', 'both'] as const)('saves %s through the save path and says so', async (mode) => {
    current = panel({ mode: mode === 'flow' ? 'both' : 'flow' });
    await open();
    choices().find((radio) => radio.value === mode)!.click();
    await settled();
    expect(extensionsRecordMode).toHaveBeenCalledWith('/p', mode);
    expect(choices().find((radio) => radio.value === mode)!.checked).toBe(true);
    expect(section()?.querySelector('.st-record-saved')?.textContent).toMatch(/Pull request review: /);
  });

  it('names a damaged stored value and chooses nothing', async () => {
    current = panel({ mode: null, problem: '"record" is "sideways"' });
    await open();
    expect(section()?.querySelector('[role="alert"]')?.textContent).toContain('"record" is "sideways"');
    expect(choices().some((radio) => radio.checked)).toBe(false);
  });

  it('shows the refusal of an invalid value', async () => {
    await open();
    extensionsRecordMode.mockResolvedValueOnce(panel({ error: 'The pull request record must be one of flow, ledger, both, not x.' }));
    choices()[1].click();
    await settled();
    expect(section()?.querySelector('.st-record-problem')?.textContent).toContain('must be one of');
  });

  it('keeps the problem line empty when the save worked but the extensions report something else', async () => {
    await open();
    extensionsRecordMode.mockResolvedValueOnce(panel({ mode: 'ledger', error: 'Could not drop the removed skill.' }));
    choices()[1].click();
    await settled();
    expect(section()?.querySelector('[role="alert"]')?.textContent).toBe('');
    expect(section()?.querySelector('.st-record-saved')?.textContent).toMatch(/Pull request review: /);
  });

  it('shows each option as a card with its description and no tooltip', async () => {
    await open();
    const cards = [...dialog().querySelectorAll<HTMLElement>('[data-panel="pr-record"] label.st-record-choice')];
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      expect(card.dataset.tip).toBeUndefined();
      expect(card.querySelector('.st-record-tip')?.textContent).not.toBe('');
    }
  });

  it('falls back to the last saved value, not the opening one, when a later save fails', async () => {
    await open();
    choices()[1].click();
    await settled();
    extensionsRecordMode.mockRejectedValueOnce(new Error('disk full'));
    choices()[2].click();
    await settled();
    expect(choices().filter((radio) => radio.checked).map((radio) => radio.value)).toEqual(['ledger']);
    expect(section()?.querySelector('.st-record-problem')?.textContent).toContain('disk full');
  });

  it('is shown, with its table of contents entry, in the installed build', async () => {
    await open();
    expect(section()).not.toBeNull();
    expect(dialog().querySelector('.st-toc-item[data-category="pr-record"]')).not.toBeNull();
    expect(labels()).toEqual(['Guided PR Review', 'Ledger PR Review', 'Both']);
  });

  it('is absent when the setting cannot be loaded', async () => {
    extensionsLoad.mockRejectedValueOnce(new Error('boom'));
    await open();
    expect(section()).toBeNull();
  });

  it('is found by searching for its words', async () => {
    await open();
    const search = dialog().querySelector<HTMLInputElement>('.st-search')!;
    search.value = 'ledger';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(section()?.hidden).toBe(false);
  });

  describe('its place in the dialog', () => {
    const tocLabel = () => [...dialog().querySelectorAll<HTMLElement>('.st-toc-label')].find((node) => node.textContent === 'Integrations')!;
    const tocButton = (id: string) => dialog().querySelector<HTMLButtonElement>(`.st-toc-item[data-category="${id}"]`)!;
    const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

    it('is listed with the settings categories, before the Integrations label and outside its group', async () => {
      await open();
      expect(follows(tocButton('pr-record'), tocLabel())).toBe(true);
      expect(tocLabel().parentElement!.contains(tocButton('pr-record'))).toBe(false);
      expect(tocLabel().parentElement!.contains(tocButton('cli'))).toBe(true);
      expect(tocLabel().parentElement!.contains(tocButton('rtk'))).toBe(true);
    });

    it('has its section before the CLI section', async () => {
      await open();
      const cli = dialog().querySelector<HTMLElement>('.st-panel[data-panel="cli"]')!;
      expect(follows(section()!, cli)).toBe(true);
    });

    it('filters to its section when its button is clicked', async () => {
      await open();
      tocButton('pr-record').click();
      expect(section()?.hidden).toBe(false);
      expect(dialog().querySelector<HTMLElement>('.st-panel[data-panel="cli"]')?.hidden).toBe(true);
    });
  });
});
