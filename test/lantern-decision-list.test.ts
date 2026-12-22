// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LanternAdr, PrimitiveEntry, PrimitivesSection } from '../src/main/lantern';
import { ADR_ACTION, ADR_KIND, PRIMITIVE_IMPORTANCE, PRIMITIVE_KIND, PRIMITIVE_USE } from '../src/shared/lantern-kinds';
import { decisionListBlock, decisionListItems } from '../src/renderer/lib/lanterndecisionlist';
import { copyText } from '../src/renderer/lib/lanternsections/search';
import { decisionsIn } from '../src/renderer/lib/lanternsections/registry';
import { mapOf } from './helpers/lantern-map';
import { cite } from './helpers/lantern-sections';

const primitive = (id: string, importance: PrimitiveEntry['importance'], text = `Use ${id}`): PrimitiveEntry => ({ id, text, replaces: `hand-written ${id}`, importance, group: null, cites: [cite('src/auth.ts', 'isAdmin')] });

const PRIMITIVES: PrimitivesSection = {
  id: 'primitives',
  file: '.lantern/sections/primitives.section',
  type: 'primitives',
  platform: null,
  title: null,
  intro: null,
  groups: [],
  primitives: [primitive('checkAccess', 'normal', 'Use for every permission check'), primitive('quietHelper', 'niche'), primitive('loudHelper', 'core'), ...[1, 2, 3, 4, 5, 6].map((n) => primitive(`extra${n}`, 'normal'))],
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
const refs = {
  primitives: [
    { use: PRIMITIVE_USE.used, id: 'quietHelper' },
    { use: PRIMITIVE_USE.used, id: 'checkAccess' },
    { use: PRIMITIVE_USE.expanded, id: 'loudHelper' },
  ],
  adrs: [{ action: ADR_ACTION.added, slug: ADR.slug }],
};

const open = () => vi.fn<(key: string) => void>();

describe('decision list items', () => {
  it('puts decisions first, then core, normal and niche primitives, each resolved against the map', () => {
    const items = decisionListItems(refs, entries);
    expect(items.map((i) => [i.kind, i.verb, i.id, i.importance])).toEqual([
      [ADR_KIND, 'added', ADR.slug, null],
      [PRIMITIVE_KIND.prim, 'expanded', 'loudHelper', PRIMITIVE_IMPORTANCE.core],
      [PRIMITIVE_KIND.prim, 'used', 'checkAccess', PRIMITIVE_IMPORTANCE.normal],
      [PRIMITIVE_KIND.prim, 'used', 'quietHelper', PRIMITIVE_IMPORTANCE.niche],
    ]);
  });

  it('marks what the pull request changed apart from what it only used', () => {
    const items = decisionListItems(refs, entries);
    expect(items.map((i) => [i.id, i.changed])).toEqual([
      [ADR.slug, true],
      ['loudHelper', true],
      ['checkAccess', false],
      ['quietHelper', false],
    ]);
  });

  it('carries the key of the Decisions panel entry and the text the panel copies', () => {
    const items = decisionListItems(refs, entries);
    const found = (id: string) => entries.find((e) => e.id === id) as NonNullable<(typeof entries)[number]>;
    expect(items.map((i) => i.key)).toEqual(items.map((i) => found(i.id).key));
    expect(items.map((i) => i.copy)).toEqual(items.map((i) => copyText(found(i.id))));
    expect(items.find((i) => i.id === 'checkAccess')?.tip).toContain('Replaces: hand-written checkAccess');
  });

  it('keeps an id the map lacks as unknown, with no key and nothing to copy, and does not throw', () => {
    const items = decisionListItems({ primitives: [{ use: PRIMITIVE_USE.expanded, id: 'ghost' }], adrs: [{ action: ADR_ACTION.superseded, slug: 'gone' }] }, entries);
    expect(items.map((i) => [i.id, i.key, i.copy])).toEqual([
      ['gone', null, null],
      ['ghost', null, null],
    ]);
  });

  it('does not match a not-a-primitive entry to a primitive ref', () => {
    const [item] = decisionListItems({ primitives: [{ use: PRIMITIVE_USE.used, id: 'legacyGuard' }] }, entries);
    expect(item.key).toBeNull();
  });

  it('builds nothing for a pull request that records none', () => {
    expect(decisionListBlock(decisionListItems({}, entries), { pr: '1', place: 'side', open: open() })).toBeNull();
  });
});

describe('the decision list', () => {
  let write: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    write = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
  });

  it('shows one line per entry: the name, what the pull request did, and the level only where it is core or niche', () => {
    const block = decisionListBlock(decisionListItems(refs, entries), { pr: '1', place: 'side', open: open() }) as HTMLElement;
    expect(block.querySelector('.lt-decisions-count')?.textContent).toBe('4');
    const row = (id: string) => block.querySelector<HTMLElement>(`[data-dec-id="${id}"]`) as HTMLElement;
    expect(row('loudHelper').querySelector('.lt-decision-name')?.textContent).toBe('loudHelper');
    expect(row('loudHelper').querySelector('.lt-decision-verb')?.textContent).toBe('expanded');
    expect(row('loudHelper').querySelector('.lt-decision-level')?.textContent).toBe('Core');
    expect(row('quietHelper').querySelector('.lt-decision-level')?.textContent).toBe('Niche');
    expect(row('checkAccess').querySelector('.lt-decision-level')).toBeNull();
    expect(row('checkAccess').dataset.decChange).toBe('false');
    expect(row(ADR.slug).dataset.decChange).toBe('true');
    expect(row('checkAccess').querySelector('.lt-decision-line')).toBeNull();
    expect(row('checkAccess').querySelector<HTMLElement>('.lt-decision-open')?.dataset.tip).toContain('Replaces: hand-written checkAccess');
  });

  it('opens the entry of the Decisions panel on a click, and does nothing for an unknown one', () => {
    const picked = open();
    const items = decisionListItems({ primitives: [{ use: PRIMITIVE_USE.used, id: 'checkAccess' }, { use: PRIMITIVE_USE.used, id: 'ghost' }] }, entries);
    const block = decisionListBlock(items, { pr: '1', place: 'ledger', open: picked }) as HTMLElement;
    block.querySelector<HTMLElement>('[data-dec-id="checkAccess"] .lt-decision-open')?.click();
    block.querySelector<HTMLElement>('[data-dec-id="ghost"] .lt-decision-open')?.click();
    expect(picked.mock.calls).toEqual([[entries.find((e) => e.id === 'checkAccess')?.key, block.querySelector('[data-dec-id="checkAccess"] .lt-decision-open')]]);
    const ghost = block.querySelector<HTMLElement>('[data-dec-id="ghost"]') as HTMLElement;
    expect(ghost.dataset.unknown).toBe('true');
    expect(ghost.querySelector('.lt-decision-note')?.textContent).toBe('not in the map');
    expect(ghost.querySelector('.lt-decision-copy')).toBeNull();
  });

  it('writes the panel text to the clipboard on Copy, and says so', async () => {
    const block = decisionListBlock(decisionListItems(refs, entries), { pr: '1', place: 'side', open: open() }) as HTMLElement;
    const button = block.querySelector<HTMLButtonElement>(`[data-dec-id="${ADR.slug}"] .lt-decision-copy`) as HTMLButtonElement;
    button.click();
    await vi.waitFor(() => expect(button.dataset.copied).toBe('true'));
    const adr = entries.find((e) => e.id === ADR.slug) as NonNullable<(typeof entries)[number]>;
    expect(write).toHaveBeenCalledWith(copyText(adr));
  });

  it('shows the first five of many and a toggle for the rest, and remembers it for the pull request', () => {
    const many = { primitives: PRIMITIVES.primitives.map((p) => ({ use: PRIMITIVE_USE.used, id: p.id })) };
    const items = decisionListItems(many, entries);
    const build = () => decisionListBlock(items, { pr: '77', place: 'side', open: open() }) as HTMLElement;
    const visible = (block: HTMLElement) => [...block.querySelectorAll<HTMLElement>('.lt-decision')].filter((row) => !row.hidden).length;
    const block = build();
    const more = block.querySelector<HTMLButtonElement>('.lt-decisions-more') as HTMLButtonElement;
    expect(visible(block)).toBe(5);
    expect(more.textContent).toBe(`Show all ${items.length}`);
    expect(more.getAttribute('aria-expanded')).toBe('false');
    more.click();
    expect(visible(block)).toBe(items.length);
    expect(more.textContent).toBe('Show fewer');
    expect(visible(build())).toBe(items.length);
    (build().querySelector('.lt-decisions-more') as HTMLButtonElement).click();
    expect(visible(build())).toBe(5);
  });

  it('has no toggle for a short list', () => {
    const block = decisionListBlock(decisionListItems(refs, entries), { pr: '2', place: 'side', open: open() }) as HTMLElement;
    expect(block.querySelector('.lt-decisions-more')).toBeNull();
  });
});
