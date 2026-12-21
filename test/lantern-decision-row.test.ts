// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LanternAdr, PrimitivesSection } from '../src/main/lantern';
import { ADR_ACTION, ADR_KIND, PRIMITIVE_KIND, PRIMITIVE_USE } from '../src/shared/lantern-kinds';
import { decisionRowBlock, decisionRowItems } from '../src/renderer/lib/lanterndecisionrow';
import { copyText } from '../src/renderer/lib/lanternsections/search';
import { decisionsIn } from '../src/renderer/lib/lanternsections/registry';
import { mapOf } from './helpers/lantern-map';
import { cite } from './helpers/lantern-sections';

const PRIMITIVES: PrimitivesSection = {
  id: 'primitives',
  file: '.lantern/sections/primitives.section',
  type: 'primitives',
  platform: null,
  title: null,
  intro: null,
  groups: [],
  primitives: [{ id: 'checkAccess', text: 'Use for every permission check', replaces: 'ad hoc role comparisons', importance: 'normal', group: null, cites: [cite('src/auth.ts', 'isAdmin')] }],
  notPrimitives: [{ id: 'legacyGuard', text: 'Half-finished migration', group: null, cites: [cite('src/old.ts', null, false)] }],
};

const ADR: LanternAdr = {
  slug: 'no-generic-resource-hook',
  file: '.lantern/adr/no-generic-resource-hook.adr',
  opened: '2026-12-01',
  status: 'accepted',
  supersededBy: null,
  features: [],
  cites: [cite('src/order.ts', 'load')],
  title: 'No generic resource hook',
  doing: 'Call the typed client directly',
  why: 'Agents reimplemented the error handling',
  notDoing: '',
  revisit: '',
};

const entries = decisionsIn(mapOf({ sections: [PRIMITIVES], adrs: [ADR] }), '', new Set());
const refs = { primitives: [{ use: PRIMITIVE_USE.used, id: 'checkAccess' }], adrs: [{ action: ADR_ACTION.added, slug: ADR.slug }] };

describe('decision row', () => {
  it('resolves each ref against the map, with the verb and the kind of the record', () => {
    const items = decisionRowItems(refs, entries);
    expect(items.map((i) => [i.kind, i.verb, i.id, i.line])).toEqual([
      [PRIMITIVE_KIND.prim, 'used', 'checkAccess', 'Use for every permission check'],
      [ADR_KIND, 'added', ADR.slug, 'No generic resource hook'],
    ]);
  });

  it('copies the same text the Decisions panel copies', () => {
    const items = decisionRowItems(refs, entries);
    expect(items.map((i) => i.copy)).toEqual(entries.filter((e) => e.id !== 'legacyGuard').map(copyText));
  });

  it('shows an id the map lacks as unknown, with nothing to copy, and does not throw', () => {
    const items = decisionRowItems({ primitives: [{ use: PRIMITIVE_USE.expanded, id: 'ghost' }], adrs: [{ action: ADR_ACTION.superseded, slug: 'gone' }] }, entries);
    expect(items.every((i) => i.copy === null)).toBe(true);
    const block = decisionRowBlock(items) as HTMLElement;
    expect([...block.querySelectorAll<HTMLElement>('.lt-decision')].every((one) => one.dataset.unknown === 'true')).toBe(true);
    expect(block.querySelector('.lt-decision-copy')).toBeNull();
  });

  it('does not match a not-a-primitive entry to a primitive ref', () => {
    const [item] = decisionRowItems({ primitives: [{ use: PRIMITIVE_USE.used, id: 'legacyGuard' }] }, entries);
    expect(item.copy).toBeNull();
  });

  it('builds nothing for a pull request that records none', () => {
    expect(decisionRowBlock(decisionRowItems({}, entries))).toBeNull();
  });

  describe('the row', () => {
    let write: ReturnType<typeof vi.fn>;
    beforeEach(() => {
      write = vi.fn(() => Promise.resolve());
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    });

    it('shows verb, id and one sentence per entry, with the details on hover', () => {
      const block = decisionRowBlock(decisionRowItems(refs, entries)) as HTMLElement;
      const one = block.querySelector<HTMLElement>('[data-dec-id="checkAccess"]') as HTMLElement;
      expect(one.querySelector('.lt-decision-verb')?.textContent).toBe('used');
      expect(one.querySelector('.lt-decision-id')?.textContent).toBe('checkAccess');
      expect(one.querySelector('.lt-decision-line')?.textContent).toBe('Use for every permission check');
      expect(one.dataset.tip).toContain('Replaces: ad hoc role comparisons');
    });

    it('writes the panel text to the clipboard on Copy', async () => {
      const block = decisionRowBlock(decisionRowItems(refs, entries)) as HTMLElement;
      const button = block.querySelector<HTMLButtonElement>('[data-dec-id="no-generic-resource-hook"] .lt-decision-copy') as HTMLButtonElement;
      button.click();
      await Promise.resolve();
      const adr = entries.find((e) => e.id === ADR.slug);
      expect(write).toHaveBeenCalledWith(copyText(adr as NonNullable<typeof adr>));
    });
  });
});
