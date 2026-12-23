// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LanternAdr, LanternMap, LanternPr, LanternPrEntries, LanternPrOverlay, PrimitiveEntry, PrimitivesSection } from '../src/main/lantern';
import type { LedgerRead } from '../src/shared/lantern-facts';
import { ADR_ACTION, PRIMITIVE_USE } from '../src/shared/lantern-kinds';
import { compareId } from '../src/shared/local-review';
import { mountLanternView } from '../src/renderer/lib/lanternview';
import type { ViewOptions } from '../src/renderer/lib/lanternview';
import { mapOf, node, pr } from './helpers/lantern-map';
import { cite } from './helpers/lantern-sections';

const prim = (id: string, text: string, extra: Partial<PrimitiveEntry> = {}): PrimitiveEntry => ({ id, text, replaces: '', importance: 'normal', group: null, cites: [cite('src/a.ts')], ...extra });
const section = (primitives: PrimitiveEntry[], groups: PrimitivesSection['groups'] = []): PrimitivesSection => ({ id: 'primitives', file: '.lantern/sections/primitives.section', type: 'primitives', platform: null, title: null, intro: null, groups, primitives, notPrimitives: [] });
const adr = (slug: string, title: string, extra: Partial<LanternAdr> = {}): LanternAdr => ({ slug, file: `.lantern/adr/${slug}.adr`, opened: '2026-12-01', status: 'accepted', supersededBy: null, features: [], cites: [cite('src/a.ts')], title, doing: `${title} doing`, why: `${title} why`, notDoing: `${title} not`, revisit: `${title} revisit`, ...extra });

const DISK = section([prim('old-one', 'old text'), prim('steady', 'steady on disk')]);
const OLD_ADR = adr('old-adr', 'Old decision');
const BRANCH_ONLY = 'src/branch-only.ts';

function entriesOf(extra: Partial<LanternPrEntries> = {}): LanternPrEntries {
  return {
    sections: [section([prim('new-one', 'new text', { group: 'core', replaces: 'the old way', cites: [cite('src/a.ts', 'go'), cite(BRANCH_ONLY), cite('src/gone.ts', null, false)] }), prim('old-one', 'expanded text'), prim('steady', 'steady on branch')], [{ id: 'core', label: 'Core rules' }])],
    adrs: [adr('new-adr', 'New decision'), adr('old-adr', 'Old decision', { status: 'superseded', supersededBy: 'new-adr' })],
    fallbackKeys: [],
    newer: true,
    ...extra,
  };
}

const REFS: Pick<LanternPr, 'primitives' | 'adrs'> = {
  primitives: [
    { use: PRIMITIVE_USE.added, id: 'new-one' },
    { use: PRIMITIVE_USE.expanded, id: 'old-one' },
    { use: PRIMITIVE_USE.used, id: 'steady' },
    { use: PRIMITIVE_USE.added, id: 'nowhere' },
  ],
  adrs: [
    { action: ADR_ACTION.added, slug: 'new-adr' },
    { action: ADR_ACTION.superseded, slug: 'old-adr' },
  ],
};

const mounted: ReturnType<typeof mountLanternView>[] = [];

afterEach(() => {
  localStorage.clear();
  for (const view of mounted.splice(0)) view.dispose();
  document.body.replaceChildren();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const overlayWith = (id: string, entries: LanternPrEntries | undefined): LanternPrOverlay => ({ prId: id, tip: 'tip', nodes: [], relations: [], missing: [], warnings: [], ...(entries ? { entries } : {}) });

interface Setup {
  record?: Partial<LanternPr>;
  entries?: LanternPrEntries;
  opts?: ViewOptions;
}

async function open({ record = {}, entries = entriesOf(), opts = {} }: Setup = {}) {
  const one = pr('9', { tip: 'tip', files: [], ...REFS, ...record });
  const map: LanternMap = mapOf({ nodes: [node('src/a.ts', 'service')], prs: [one], sections: [DISK], adrs: [OLD_ADR] });
  const read = vi.fn(async (id: string) => overlayWith(id, entries));
  const root = document.createElement('div');
  document.body.appendChild(root);
  const view = mountLanternView(root, map, { pr: one.id, readPrOverlay: read, ...opts });
  mounted.push(view);
  await settle();
  return { root, map, view, read };
}

const side = (root: HTMLElement) => root.querySelector('.lt-side:not(.lt-overview)') as HTMLElement;
const panel = (root: HTMLElement) => root.querySelector('.lt-overlay') as HTMLElement;
const row = (scope: ParentNode, id: string) => scope.querySelector(`.lt-decision[data-dec-id="${id}"]`) as HTMLElement;
const openButton = (scope: ParentNode, id: string) => row(scope, id).querySelector('.lt-decision-open') as HTMLButtonElement;
const escape = () => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
const entry = (root: HTMLElement, key: string) => panel(root).querySelector(`[data-dec-key="${key}"]`) as HTMLElement;

async function copied(scope: ParentNode, id: string) {
  const write = vi.fn(async (_text: string) => undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } });
  (row(scope, id).querySelector('.lt-decision-copy') as HTMLElement).click();
  await settle();
  return write.mock.calls[0]?.[0];
}

function show(scope: ParentNode) {
  (scope.querySelector('.lt-decisions-more') as HTMLElement | null)?.click();
}

describe('entries of a pull request that the checked-out map does not have', () => {
  it('have a key, text and copy in the list, and only an entry found nowhere stays unknown', async () => {
    const { root } = await open();
    show(side(root));
    const added = row(side(root), 'new-one');
    expect(added.dataset.unknown).toBe('false');
    expect(added.dataset.decKey).toBe('prim:primitives:new-one');
    expect(openButton(side(root), 'new-one').dataset.tip).toContain('new text');
    expect(added.textContent).not.toContain('not in the map');
    expect(row(side(root), 'new-adr').dataset.unknown).toBe('false');
    expect(row(side(root), 'nowhere').dataset.unknown).toBe('true');
    expect(await copied(side(root), 'new-one')).toBe(
      '.lantern/sections/primitives.section\nnew-one\n\nWhen to use: new text\nReplaces: the old way\nFiles: src/a.ts#go, src/branch-only.ts, src/gone.ts',
    );
  });

  it('open with the full content and one line saying where they come from, and closing returns focus', async () => {
    const { root } = await open();
    show(side(root));
    const button = openButton(side(root), 'new-one');
    button.focus();
    button.click();
    const shown = entry(root, 'prim:primitives:new-one');
    expect(shown.querySelector('details')?.hasAttribute('open')).toBe(true);
    expect(shown.textContent).toContain('new text');
    expect(shown.textContent).toContain('the old way');
    expect(shown.textContent).toContain('Core rules');
    expect(shown.querySelector('.dx-from')?.textContent).toBe('From this pull request, not in the checked-out map yet.');
    expect(entry(root, 'prim:primitives:steady').querySelector('.dx-from')).toBeNull();
    escape();
    expect(panel(root).hidden).toBe(true);
    expect(document.activeElement).toBe(openButton(side(root), 'new-one'));
  });

  it('show an ADR with everything it says', async () => {
    const { root } = await open();
    show(side(root));
    openButton(side(root), 'new-adr').click();
    const text = entry(root, 'adr:new-adr').textContent;
    for (const part of ['New decision doing', 'New decision why', 'New decision not', 'New decision revisit', 'accepted']) expect(text).toContain(part);
  });

  it('show the pull request version of a changed entry, and the disk version of a used one', async () => {
    const { root } = await open();
    show(side(root));
    expect(openButton(side(root), 'old-one').dataset.tip).toContain('expanded text');
    expect(openButton(side(root), 'steady').dataset.tip).toContain('steady on disk');
    openButton(side(root), 'old-adr').click();
    expect(entry(root, 'adr:old-adr').querySelector('.dx-status')?.textContent).toBe('superseded');
    expect(panel(root).querySelectorAll('[data-dec-key="adr:old-adr"]')).toHaveLength(1);
  });

  it('keep the disk version of a changed entry when the checkout already has the pull request', async () => {
    const { root } = await open({ entries: entriesOf({ newer: false }) });
    show(side(root));
    expect(openButton(side(root), 'old-one').dataset.tip).toContain('old text');
    expect(openButton(side(root), 'new-one').dataset.tip).toContain('new text');
  });

  it('do not promise an entry the checkout already dropped again', async () => {
    const { root } = await open({ entries: entriesOf({ newer: false }) });
    show(side(root));
    openButton(side(root), 'new-one').click();
    expect(entry(root, 'prim:primitives:new-one').querySelector('.dx-from')?.textContent).toBe('From this pull request, no longer in the checked-out map.');
  });

  it('stay out of the general panel, its counts and search', async () => {
    const { root } = await open();
    const bar = () => root.querySelector('button[data-section="decisions"]') as HTMLElement;
    const count = bar().dataset.tip;
    bar().click();
    expect(panel(root).querySelectorAll('[data-dec-key]')).toHaveLength(3);
    expect(panel(root).textContent).not.toContain('new text');
    expect(panel(root).textContent).toContain('old text');
    escape();
    show(side(root));
    openButton(side(root), 'new-one').click();
    expect(panel(root).querySelectorAll('[data-dec-key]')).toHaveLength(4);
    expect(bar().dataset.tip).toBe(count);
    escape();
    bar().click();
    expect(panel(root).querySelectorAll('[data-dec-key]')).toHaveLength(3);
    expect(panel(root).textContent).not.toContain('new text');
  });

  it('are applied for an overlay with entries but no nodes, and for a merged pull request', async () => {
    const { root, read } = await open({ record: { state: 'merged', tip: undefined } });
    expect(read).toHaveBeenCalledWith('9', 'en');
    show(side(root));
    expect(row(side(root), 'new-one').dataset.unknown).toBe('false');
  });

  it('say comparison for a local comparison', async () => {
    const { root } = await open({ record: { id: compareId('main', 'feat/x'), source: 'local' } });
    show(side(root));
    openButton(side(root), 'new-one').click();
    expect(entry(root, 'prim:primitives:new-one').querySelector('.dx-from')?.textContent).toBe('From this comparison, not in the checked-out map yet.');
  });

  it('behave as before when the overlay has none', async () => {
    const { root } = await open({ entries: undefined, opts: { readPrOverlay: async (id) => overlayWith(id, undefined) } });
    show(side(root));
    expect(row(side(root), 'new-one').dataset.unknown).toBe('true');
    expect(openButton(side(root), 'old-one').dataset.tip).toContain('old text');
  });

  it('are read again after the map is updated', async () => {
    const { view, map, read } = await open();
    view.update({ ...map });
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('give way to the disk version once a map update brings the open entry in', async () => {
    let newer = true;
    const readPrOverlay = async (id: string) => overlayWith(id, entriesOf({ newer }));
    const { root, view, map } = await open({ opts: { readPrOverlay } });
    show(side(root));
    openButton(side(root), 'new-one').click();
    view.update({ ...map });
    await settle();
    expect(entry(root, 'prim:primitives:new-one').querySelector('.dx-from')).not.toBeNull();
    newer = false;
    view.update({ ...map, sections: [section([...DISK.primitives, prim('new-one', 'new text', { replaces: 'the old way' })])] });
    await settle();
    expect(entry(root, 'prim:primitives:new-one').querySelector('.dx-from')).toBeNull();
  });

  it('keep the open entry on the pull request version across a map update', async () => {
    const { root, view, map } = await open();
    show(side(root));
    openButton(side(root), 'old-adr').click();
    view.update({ ...map });
    await settle();
    expect(entry(root, 'adr:old-adr').querySelector('.dx-status')?.textContent).toBe('superseded');
    expect(entry(root, 'adr:old-adr').querySelector('.dx-from')).not.toBeNull();
  });

  it('follow a new tip of the pull request while the entry is open', async () => {
    let text = 'new text';
    const readPrOverlay = async (id: string) => overlayWith(id, entriesOf({ sections: [section([prim('new-one', text)])] }));
    const { root, view, map } = await open({ opts: { readPrOverlay } });
    show(side(root));
    openButton(side(root), 'new-one').click();
    text = 'newer text';
    view.update({ ...map, prs: map.prs.map((p) => ({ ...p, tip: 'next' })) });
    await settle();
    expect(entry(root, 'prim:primitives:new-one').textContent).toContain('newer text');
  });

  it('take the entry away once the pull request is no longer selected', async () => {
    const { root } = await open();
    show(side(root));
    openButton(side(root), 'new-one').click();
    (root.querySelector('[data-pr-back]') as HTMLElement).click();
    expect(entry(root, 'prim:primitives:new-one')).toBeNull();
  });

  it('are read again when the map is updated while a read is still running', async () => {
    const answers: (() => void)[] = [];
    const read = vi.fn((id: string) => new Promise<LanternPrOverlay>((resolve) => answers.push(() => resolve(overlayWith(id, entriesOf())))));
    const { view, map } = await open({ opts: { readPrOverlay: read } });
    view.update({ ...map });
    answers[0]();
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('are listed and opened from the ledger too', async () => {
    const facts: LedgerRead = { present: true, ok: true, doc: { id: '9', title: 'PR 9 title', url: '', branch: 'feat/pr-9', base: 'main', head: 'a'.repeat(40), purpose: 'It does a thing.', facts: [] } };
    const { root } = await open({ opts: { readPrFacts: async () => facts } });
    (root.querySelector('button[data-view="ledger"]') as HTMLElement).click();
    const ledger = () => root.querySelector('.lt-ledger') as HTMLElement;
    show(ledger());
    const button = openButton(ledger(), 'new-one');
    button.focus();
    button.click();
    expect(entry(root, 'prim:primitives:new-one').querySelector('details')?.hasAttribute('open')).toBe(true);
    escape();
    expect(document.activeElement).toBe(openButton(ledger(), 'new-one'));
  });
});

describe('citations of an entry from a pull request', () => {
  async function cites() {
    const readPrFile = vi.fn(async () => ({ ok: true, text: 'branch text', truncated: false, binary: false, version: 'branch' as const }));
    const readFile = vi.fn(async () => ({ exists: true, text: 'disk text', truncated: 0 }));
    const { root } = await open({ opts: { readPrFile, readFile } });
    show(side(root));
    openButton(side(root), 'new-one').click();
    return { root, readPrFile, readFile, shown: entry(root, 'prim:primitives:new-one') };
  }

  it('open the pull request version of a file, never the one on disk', async () => {
    const { root, readPrFile, readFile, shown } = await cites();
    (shown.querySelector(`button[data-code="${BRANCH_ONLY}"]`) as HTMLElement).click();
    await settle();
    expect(readPrFile).toHaveBeenCalledWith('9', BRANCH_ONLY);
    expect(readFile).not.toHaveBeenCalled();
    expect(root.querySelector('.lt-code-modal')).not.toBeNull();
  });

  it('are inactive for a file the pull request does not have, and do not select a file the graph lacks', async () => {
    const { shown } = await cites();
    expect(shown.querySelector('[data-code="src/gone.ts"], [data-cite="src/gone.ts"]')).toBeNull();
    expect(shown.querySelector(`[data-cite="${BRANCH_ONLY}"]`)).toBeNull();
    expect(shown.querySelector('[data-cite="src/a.ts"]')).not.toBeNull();
  });
});
