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
  groups: [],
  primitives: [
    { id: 'checkAccess', text: 'Use for every permission check', replaces: 'ad hoc role comparisons', importance: 'normal', group: null, cites: [cite('src/auth.ts', 'isAdmin')] },
    { id: 'orderState', text: 'Use to move an order between states', replaces: '', importance: 'normal', group: null, cites: [cite('src/order.ts')] },
  ],
  notPrimitives: [{ id: 'legacyGuard', text: 'Half-finished migration, nobody calls it', group: null, cites: [cite('src/old.ts', null, false)] }],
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

  it('groups decisions apart from primitives and not-primitives, each with its count', () => {
    const root = mountPanel();
    expect(q(root, '.lt-sec[data-section="decisions"]').textContent).toBe('Decisions 5');
    openSection(root, 'decisions');
    const groups = [...overlay(root).querySelectorAll<HTMLElement>('[data-dec-group]')];
    expect(groups.map((g) => g.dataset.decGroup)).toEqual(['adr', 'prim', 'notprim']);
    expect(groups.map((g) => q(g, '.dx-group-count').textContent)).toEqual(['2', '2', '1']);
    expect(keys(root)).toEqual(['adr:no-generic-resource-hook', 'adr:old-auth-flow', 'prim:primitives:checkAccess', 'prim:primitives:orderState', 'notprim:primitives:legacyGuard']);
    expect([...root.querySelectorAll('.dx-kind')].map((c) => c.textContent)).toEqual(['All 5', 'Decisions 2', 'Primitives 2', 'Not primitives 1']);
    expect(overlay(root).querySelector('[data-dec-key^="prim:"] .sx-badge')).toBeNull();
  });

  it('reads the status of a decision at a glance, and says what replaced a superseded one', () => {
    const root = mountPanel();
    openSection(root, 'decisions');
    const status = (slug: string) => q(root, `[data-dec-key="adr:${slug}"] .dx-status`);
    expect(status('no-generic-resource-hook').dataset.status).toBe('accepted');
    expect(status('no-generic-resource-hook').textContent).toBe('accepted');
    expect(status('old-auth-flow').dataset.status).toBe('superseded');
    expect(status('old-auth-flow').dataset.tip).toContain('replaced by a newer decision');
    expect(q(root, '[data-dec-key="adr:old-auth-flow"] .dx-sub').textContent).toContain('replaced by no-generic-resource-hook');
  });

  it('keeps one line per entry and shows the full text, what it covers and the ADR fields on expand', () => {
    const root = mountPanel();
    openSection(root, 'decisions');
    const row = q(root, '[data-dec-key="prim:primitives:checkAccess"]');
    expect(row.querySelectorAll('summary')).toHaveLength(1);
    expect(q(row, '.dx-line').textContent).toBe('Use for every permission check');
    expect(q(row, '.dx-meta').textContent).toBe('1 file');
    expect(row.querySelector('details')?.open).toBe(false);
    expect(q(row, '.dx-detail').textContent).toContain('Use for every permission check');
    expect(q(row, '.dx-covers [data-cite="src/auth.ts"]').textContent).toBe('auth.ts#isAdmin');

    const adr = q(root, '[data-dec-key="adr:no-generic-resource-hook"]');
    const labels = [...adr.querySelectorAll('.dx-label')].map((l) => l.textContent);
    expect(labels).toEqual(['Doing', 'Why', 'Not doing', 'Revisit when', 'Covers']);
    expect(q(adr, '.dx-covers').textContent).toContain('orders');
    expect(q(adr, '.dx-meta').textContent).toBe('1 file\u2002\u00b7\u20021 feature');
  });

  it('narrows to one kind from the chips, with the counts following the search', () => {
    const root = mountPanel();
    openSection(root, 'decisions');
    const chip = (kind: string) => q(root, `[data-dec-kind-input][value="${kind}"]`) as HTMLInputElement;
    chip('adr').checked = true;
    chip('adr').dispatchEvent(new Event('change', { bubbles: true }));
    expect(keys(root)).toEqual(['adr:no-generic-resource-hook', 'adr:old-auth-flow']);
    expect(q(root, '[data-dec-group="prim"]').hidden).toBe(true);

    const search = q(root, '[data-dec-filter]') as HTMLInputElement;
    search.value = 'src/auth.ts';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(keys(root)).toEqual(['adr:old-auth-flow']);
    expect(q(root, '[data-dec-count="all"]').textContent).toBe('2');
    expect(q(root, '[data-dec-count="prim"]').textContent).toBe('1');
    expect(q(root, '[data-dec-count="notprim"]').textContent).toBe('0');
  });

  it('shows no chips when the map holds only one kind', () => {
    const root = mount(mapOf({ nodes: NODES, adrs: [ADRS[0]] }));
    openSection(root, 'decisions');
    expect(root.querySelector('.dx-kinds')).toBeNull();
    expect(keys(root)).toEqual(['adr:no-generic-resource-hook']);
  });

  it('says so, with the query, when nothing matches, and recovers when it is cleared', () => {
    const root = mountPanel();
    openSection(root, 'decisions');
    const empty = q(root, '.dx-empty');
    expect(empty.hidden).toBe(true);
    const search = q(root, '[data-dec-filter]') as HTMLInputElement;
    search.value = 'nothing like this';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(keys(root)).toEqual([]);
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toContain('Nothing matches \u201cnothing like this\u201d.');
    expect([...overlay(root).querySelectorAll<HTMLElement>('[data-dec-group]')].every((g) => g.hidden)).toBe(true);
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(empty.hidden).toBe(true);
    expect(keys(root)).toHaveLength(5);
  });

  it('keeps the search and the kind when the panel is closed and opened again', () => {
    const root = mountPanel();
    openSection(root, 'decisions');
    const search = q(root, '[data-dec-filter]') as HTMLInputElement;
    search.value = 'orders';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    const chip = q(root, '[data-dec-kind-input][value="adr"]') as HTMLInputElement;
    chip.checked = true;
    chip.dispatchEvent(new Event('change', { bubbles: true }));
    openSection(root, 'decisions');
    openSection(root, 'decisions');
    expect((q(root, '[data-dec-filter]') as HTMLInputElement).value).toBe('orders');
    expect((q(root, '[data-dec-kind-input][value="adr"]') as HTMLInputElement).checked).toBe(true);
    expect(keys(root)).toEqual(['adr:no-generic-resource-hook']);
  });

  it('filters by a cited file path and copies the entry with its path, id and full text', async () => {
    const root = mountPanel();
    openSection(root, 'decisions');
    const search = q(root, '[data-dec-filter]') as HTMLInputElement;
    search.value = 'src/auth.ts';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(keys(root)).toEqual(['adr:old-auth-flow', 'prim:primitives:checkAccess']);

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
