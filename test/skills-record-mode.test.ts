// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionsPanel } from '../src/main/extensions';
import { mountExtras, mountLinker } from '../src/renderer/features/skills-extras';
import { resetBoardUi } from '../src/renderer/features/skills-roles';

const empty = { delegate: [], orchestrator: [], reviewer: [] };

function fakeIpc() {
  const panel = {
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
    recordMode: 'flow',
    recordModes: ['flow', 'ledger', 'both'],
    recordModeShown: true,
    recordModeProblem: null,
    error: null,
  } as ExtensionsPanel;
  window.ccmws = { extensionsLoad: vi.fn(async () => panel) } as unknown as typeof window.ccmws;
}

let host: HTMLElement;

beforeEach(() => {
  document.body.innerHTML = '<div id="host"></div>';
  host = document.getElementById('host')!;
  resetBoardUi();
  fakeIpc();
});

describe('the Skills dialog', () => {
  it('has no pull request record section on the Lantern skills tab, even where the record setting is shown', async () => {
    await mountExtras(host, '/p', vi.fn());
    expect(host.querySelector('[data-record]')).toBeNull();
    expect(host.querySelector('[data-segment="ledger"]')).toBeNull();
    expect(host.textContent).not.toMatch(/Ledger PR Review|Guided PR Review/);
  });

  it('has none on the Skill linker tab either', async () => {
    await mountLinker(host, '/p');
    expect(host.querySelector('[data-record]')).toBeNull();
  });
});
