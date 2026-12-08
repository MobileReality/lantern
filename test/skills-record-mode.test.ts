// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionsPanel } from '../src/main/extensions';
import { mountExtras, mountLinker } from '../src/renderer/features/skills-extras';
import { resetBoardUi } from '../src/renderer/features/skills-roles';

type Mode = 'flow' | 'ledger' | 'both';

const empty = { delegate: [], orchestrator: [], reviewer: [] };

function fakeIpc({ shown = true, mode = 'flow' as Mode | null, problem = null as string | null } = {}) {
  let recordMode = mode;
  const panel = (): ExtensionsPanel =>
    ({
      slots: empty,
      projectSlots: empty,
      projectRoot: '/p',
      projectError: null,
      alwaysOn: empty,
      switchable: empty,
      off: empty,
      locked: [],
      installed: [],
      skillLinker: null,
      skillLinkerState: 'unset',
      skillLinkerProblem: null,
      skillLinkerPath: null,
      skillLinkerFromRepo: false,
      skillLinkerSkills: 0,
      skillLinkerRoles: 0,
      recordMode,
      recordModes: ['flow', 'ledger', 'both'],
      recordModeShown: shown,
      recordModeProblem: problem,
      error: null,
    }) as ExtensionsPanel;
  window.ccmws = {
    extensionsLoad: vi.fn(async () => panel()),
    extensionsRecordMode: vi.fn(async (_project: string | null, value: Mode) => {
      recordMode = value;
      return panel();
    }),
  } as unknown as typeof window.ccmws;
}

let host: HTMLElement;
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
const option = (mode: Mode) => host.querySelector<HTMLElement>(`[data-record] [data-segment="${mode}"]`);

beforeEach(() => {
  document.body.innerHTML = '<div id="host"></div>';
  host = document.getElementById('host')!;
  resetBoardUi();
});

describe('the pull request record switch in the Lantern skills tab', () => {
  it('shows the stored mode and saves a new one through its channel', async () => {
    fakeIpc({ mode: 'flow' });
    await mountExtras(host, '/p', vi.fn());
    expect(option('flow')?.getAttribute('aria-checked')).toBe('true');
    expect(host.querySelector('[data-record]')?.textContent).toContain('What the Lantern skills write for every pull request');
    option('ledger')?.click();
    await settled();
    expect(window.ccmws.extensionsRecordMode).toHaveBeenCalledWith('/p', 'ledger');
    expect(option('ledger')?.getAttribute('aria-checked')).toBe('true');
  });

  it('does not save the mode that is already on', async () => {
    fakeIpc({ mode: 'both' });
    await mountExtras(host, '/p', vi.fn());
    option('both')?.click();
    await settled();
    expect(window.ccmws.extensionsRecordMode).not.toHaveBeenCalled();
  });

  it('names a damaged stored value', async () => {
    fakeIpc({ mode: null, problem: '"record" is "sideways"' });
    await mountExtras(host, '/p', vi.fn());
    expect(host.querySelector('[data-record] [role="alert"]')?.textContent).toContain('"record" is "sideways"');
    expect(host.querySelectorAll('[data-record] [aria-checked="true"]')).toHaveLength(0);
  });

  it('stays hidden where the Ledger is not shown, and on the Skill linker tab', async () => {
    fakeIpc({ shown: false });
    await mountExtras(host, '/p', vi.fn());
    expect(host.querySelector('[data-record]')).toBeNull();
    fakeIpc({ shown: true });
    await mountLinker(host, '/p');
    expect(host.querySelector('[data-record]')).toBeNull();
  });
});
