// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LanternAdr, PrimitivesSection } from '../src/main/lantern';
import { mapOf } from './helpers/lantern-map';
import { NODES, cite, mount, openSection, overlay, q } from './helpers/lantern-sections';

const PRIMITIVES: PrimitivesSection = {
  id: 'primitives',
  file: '.lantern/sections/primitives.section',
  type: 'primitives',
  platform: null,
  title: null,
  intro: null,
  primitives: [
    { id: 'checkAccess', text: 'Use for every permission check', replaces: 'ad hoc role comparisons', cites: [cite('src/auth.ts', 'isAdmin')] },
    { id: 'orderState', text: 'Use to move an order between states', replaces: '', cites: [cite('src/order.ts')] },
  ],
  notPrimitives: [{ id: 'legacyGuard', text: 'Half-finished migration, nobody calls it', cites: [cite('src/old.ts', null, false)] }],
};

const ADRS: LanternAdr[] = [
  {
    slug: 'no-generic-resource-hook',
    file: '.lantern/adr/no-generic-resource-hook.adr',
    opened: '2026-12-01',
    status: 'accepted',
    supersededBy: null,
    features: ['orders'],
    cites: [cite('src/order.ts', 'load')],
    title: 'No generic resource hook',
    doing: 'Call the typed client directly',
    why: 'Every agent that tried the hook reimplemented the error handling',
    notDoing: 'A useResource wrapper around every fetch',
    revisit: 'Retries become a per-call concern',
  },
  {
    slug: 'old-auth-flow',
    file: '.lantern/adr/old-auth-flow.adr',
    opened: '2026-01-01',
    status: 'superseded',
    supersededBy: 'no-generic-resource-hook',
    features: [],
    cites: [cite('src/auth.ts')],
    title: 'Old auth flow',
    doing: 'Session cookies',
    why: 'Simplest thing that worked',
    notDoing: '',
    revisit: '',
  },
];

function mountPanel() {
  return mount(mapOf({ nodes: NODES, features: [{ id: 'orders', description: 'orders' }], sections: [PRIMITIVES], adrs: ADRS }));
}

const keys = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-dec-key]')].filter((li) => !li.hidden).map((li) => li.dataset.decKey);

describe('decisions panel', () => {
  let write: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    document.body.innerHTML = '';
    write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
  });

  it('has no tab when the map has no primitives or ADRs', () => {
    const root = mount(mapOf({ nodes: NODES }));
    expect(root.querySelector('.lt-sec[data-section="decisions"]')).toBeNull();
  });

  it('lists primitives, not-primitives and ADRs in one list, marking superseded ones', () => {
    const root = mountPanel();
    expect(q(root, '.lt-sec[data-section="decisions"]').textContent).toBe('Decisions 5');
    openSection(root, 'decisions');
    expect(keys(root)).toEqual(['prim:primitives:checkAccess', 'prim:primitives:orderState', 'notprim:primitives:legacyGuard', 'adr:no-generic-resource-hook', 'adr:old-auth-flow']);
    expect(overlay(root).textContent).toContain('not a primitive');
    const old = q(root, '[data-dec-key="adr:old-auth-flow"]');
    expect(old.textContent).toContain('superseded');
    expect(old.textContent).toContain('replaced by no-generic-resource-hook');
  });

  it('filters by a cited file path and copies the entry with its path, id and full text', async () => {
    const root = mountPanel();
    openSection(root, 'decisions');
    const search = q(root, '[data-dec-filter]') as HTMLInputElement;
    search.value = 'src/auth.ts';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(keys(root)).toEqual(['prim:primitives:checkAccess', 'adr:old-auth-flow']);

    q(root, '[data-dec-key="prim:primitives:checkAccess"] [data-copy]').click();
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    const copied = write.mock.calls[0][0] as string;
    expect(copied).toContain('.lantern/sections/primitives.section');
    expect(copied).toContain('checkAccess');
    expect(copied).toContain('Use for every permission check');
    expect(copied).toContain('Replaces: ad hoc role comparisons');
    expect(copied).toContain('src/auth.ts#isAdmin');
  });

  it('filters by feature id and by text, and copies an ADR with its file path', async () => {
    const root = mountPanel();
    openSection(root, 'decisions');
    const search = q(root, '[data-dec-filter]') as HTMLInputElement;
    search.value = 'orders';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(keys(root)).toContain('adr:no-generic-resource-hook');
    expect(keys(root)).not.toContain('adr:old-auth-flow');
    search.value = 'reimplemented';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(keys(root)).toEqual(['adr:no-generic-resource-hook']);

    q(root, '[data-dec-key="adr:no-generic-resource-hook"] [data-copy]').click();
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    const copied = write.mock.calls[0][0] as string;
    expect(copied).toContain('.lantern/adr/no-generic-resource-hook.adr');
    expect(copied).toContain('Every agent that tried the hook reimplemented the error handling');
    expect(copied).toContain('Revisit when: Retries become a per-call concern');
  });

  it('jumps to a cited file in the graph', () => {
    const root = mountPanel();
    openSection(root, 'decisions');
    q(root, '[data-dec-key="prim:primitives:checkAccess"] [data-cite]').click();
    expect(overlay(root).hidden).toBe(true);
  });
});
