// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseFacts } from '../src/main/lantern-facts-parse';
import type { PrFileDiff } from '../src/main/lantern-prdiff';
import type { PrFile } from '../src/main/lantern-prfile';
import type { LedgerDoc, LedgerRead } from '../src/shared/lantern-facts';
import { createLedgerView } from '../src/renderer/lib/lanternledgerview';
import type { LedgerView } from '../src/renderer/lib/lanternledgerview';
import { mountLanternView } from '../src/renderer/lib/lanternview';
import { mapOf, node, pr } from './helpers/lantern-map';

const DRAG = 'src/renderer/lib/dragscroll.ts';
const DRAG_DIFF = ['@@ -1,5 +1,7 @@', ' export function mountDragScroll(host) {', '   let startX = 0;', '-  scrollBy(1);', '+  function move(ev) {', '+    strip.scrollLeft = startLeft - (ev.clientX - startX);', '+  }', ' }', ' export const DRAG_THRESHOLD = 4;'].join('\n');
const DRAG_TEXT = ['export function mountDragScroll(host) {', '  let startX = 0;', '  function move(ev) {', '    strip.scrollLeft = startLeft - (ev.clientX - startX);', '  }', '}', 'export const DRAG_THRESHOLD = 4;'].join('\n');
const mounted: LedgerView[] = [];
const views: ReturnType<typeof mountLanternView>[] = [];

function docOf(id: string): LedgerDoc {
  const res = parseFacts(fs.readFileSync(path.join(__dirname, 'fixtures', `${id}.facts`), 'utf8'));
  if (!res.doc) throw new Error(res.error);
  return res.doc;
}

const present = (id: string): LedgerRead => ({ present: true, ok: true, doc: docOf(id) });
const diffOf = async (_pr: string, file: string): Promise<PrFileDiff> => ({ ok: true, diff: file === DRAG ? DRAG_DIFF : '', truncated: false, binary: false });
const fileOf = async (): Promise<PrFile> => ({ ok: true, text: DRAG_TEXT, truncated: false, binary: false, version: 'branch' });

function mount(read: LedgerRead, extra: Partial<Parameters<typeof createLedgerView>[0]> = {}) {
  const view = createLedgerView({ pr: '117', project: '/demo', readDiff: diffOf, readFile: fileOf, ...extra });
  mounted.push(view);
  document.body.append(view.el);
  Object.defineProperty(view.el.querySelector('.lt-ledger-drawer'), 'clientWidth', { value: 900, configurable: true });
  view.show(read);
  return view;
}

const click = (root: ParentNode, selector: string) => (root.querySelector(selector) as HTMLElement).click();
const rows = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('.lt-ledger-fact')];

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  mounted.splice(0).forEach((v) => { v.dispose(); });
  views.splice(0).forEach((v) => { v.dispose(); });
  document.body.replaceChildren();
});

describe('the Ledger of pull request 117', () => {
  it('draws one row per fact, each with a Before to After line and a verify mark', () => {
    const view = mount(present('117'));
    const list = rows(view.el);
    expect(list).toHaveLength(11);
    for (const row of list) {
      expect(row.querySelector('.lt-ledger-was .lt-ledger-label')?.textContent).toBe('Before');
      expect(row.querySelector('.lt-ledger-arrow')?.textContent).toBe('→');
      expect(row.querySelector('.lt-ledger-now .lt-ledger-label')?.textContent).toBe('After');
      expect(row.querySelector('.lt-ledger-verify')?.textContent).toBe('?');
    }
    expect(view.el.querySelector('.lt-ledger-verified')?.textContent).toBe('0/11 verified');
    expect(list[0].querySelector('.lt-ledger-was')?.textContent).toContain('Przeciąganie nie przewijało paska');
    expect(list[0].querySelector('.lt-ledger-now')?.textContent).toContain('Przeciągnięcie paska');
  });

  it('groups the facts by block and by where, and shows the reason, decider, gap and test chips', () => {
    const view = mount(present('117'));
    const names = () => [...view.el.querySelectorAll('.lt-ledger-group-name')].map((n) => n.textContent);
    expect(names()).toEqual(['Rules', 'State', 'Effects', 'Dependencies']);
    const threshold = view.el.querySelector('[data-fact="drag.threshold"]') as HTMLElement;
    expect(threshold.querySelector('.is-reason')?.textContent).toBe('Decision');
    expect(threshold.querySelector('.is-agent')?.textContent).toBe('Decided by agent');
    expect(threshold.querySelector('.is-partial')?.textContent).toBe('Partly evidenced');
    expect((threshold.querySelector('.is-partial') as HTMLElement).dataset.tip).toContain('1–4 px');
    expect(threshold.querySelector('.is-test')?.textContent).toBe('Test');
    expect((view.el.querySelector('[data-fact="wheel.vertical"]') as HTMLElement).querySelector('.is-notest')).toBeNull();
    expect(view.el.querySelector('[data-fact="drag.chips-inert"] .is-notest')?.textContent).toBe('No test');
    click(view.el, '[data-ledger-group="where"]');
    expect(names()).toEqual(['App']);
    click(view.el, '[data-ledger-group="block"]');
    expect(names()).toHaveLength(4);
  });

  it('counts the filters and narrows the list with them', () => {
    const view = mount(present('117'));
    const count = (key: string) => view.el.querySelector(`[data-ledger-filter="${key}"] .lt-ledger-filter-n`)?.textContent;
    expect([count('agent'), count('partial'), count('notest'), count('todo')]).toEqual(['8', '5', '4', '11']);
    click(view.el, '[data-ledger-filter="agent"]');
    expect(rows(view.el)).toHaveLength(8);
    click(view.el, '[data-ledger-filter="partial"]');
    expect(rows(view.el)).toHaveLength(5);
    click(view.el, '[data-ledger-clear]');
    expect(rows(view.el)).toHaveLength(11);
  });

  it('keeps the verified facts per project and pull request', () => {
    const view = mount(present('117'));
    click(view.el, '[data-ledger-verify="drag.scrolls"]');
    expect(view.el.querySelector('.lt-ledger-verified')?.textContent).toBe('1/11 verified');
    expect(view.el.querySelector('[data-ledger-verify="drag.scrolls"]')?.textContent).toBe('✓');
    expect(view.el.querySelector('[data-ledger-filter="todo"] .lt-ledger-filter-n')?.textContent).toBe('10');
    const again = mount(present('117'));
    expect(again.el.querySelector('.lt-ledger-verified')?.textContent).toBe('1/11 verified');
    const other = mount(present('117'), { project: '/elsewhere' });
    expect(other.el.querySelector('.lt-ledger-verified')?.textContent).toBe('0/11 verified');
    click(view.el, '[data-ledger-verify="drag.scrolls"]');
    expect(view.el.querySelector('.lt-ledger-verified')?.textContent).toBe('0/11 verified');
    expect(mount(present('117')).el.querySelector('.lt-ledger-verified')?.textContent).toBe('0/11 verified');
  });

  it('shows only the diff of the anchors of one fact, taken from the diff of its file', async () => {
    const readDiff = vi.fn(diffOf);
    const view = mount(present('117'), { readDiff });
    click(view.el, '[data-ledger-diff="drag.scrolls"]');
    await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff')).not.toBeNull());
    const box = view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff') as HTMLElement;
    expect(box.querySelectorAll('.lt-ledger-line.is-added')).toHaveLength(3);
    expect(box.querySelectorAll('.lt-ledger-line.is-removed')).toHaveLength(1);
    expect(box.textContent).toContain(DRAG);
    expect(box.textContent).toContain('Evidence outside the code');
    expect(readDiff).toHaveBeenCalledWith('117', DRAG);
    click(view.el, '[data-ledger-diff="drag.scrolls"]');
    expect(view.el.querySelector('.lt-ledger-diff')).toBeNull();
  });

  it('marks each changed line of a fact by kind, with a sign and an old and a new line number', async () => {
    const view = mount(present('117'));
    click(view.el, '[data-ledger-diff="drag.scrolls"]');
    await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff')).not.toBeNull());
    const box = view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff') as HTMLElement;
    const removed = box.querySelector('.lt-ledger-line.is-removed') as HTMLElement;
    const added = box.querySelector('.lt-ledger-line.is-added') as HTMLElement;
    const context = box.querySelector('.lt-ledger-line.is-context') as HTMLElement;
    expect(removed.querySelector('.lt-ledger-sign')?.textContent).toBe('−');
    expect(removed.querySelector('.lt-ledger-ln.is-old')?.textContent).not.toBe('');
    expect(removed.querySelector('.lt-ledger-ln.is-new')?.textContent).toBe('');
    expect(added.querySelector('.lt-ledger-sign')?.textContent).toBe('+');
    expect(added.querySelector('.lt-ledger-ln.is-old')?.textContent).toBe('');
    expect(added.querySelector('.lt-ledger-ln.is-new')?.textContent).not.toBe('');
    expect(context.querySelector('.lt-ledger-ln.is-old')?.textContent).not.toBe('');
    expect(context.querySelector('.lt-ledger-ln.is-new')?.textContent).not.toBe('');
  });

  it('puts Before and After side by side in a wide ledger and in one column in a narrow one', async () => {
    const width = (view: LedgerView, px: number) => Object.defineProperty(view.el, 'clientWidth', { value: px, configurable: true });
    const open = async (px: number) => {
      const view = mount(present('117'));
      width(view, px);
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff')).not.toBeNull());
      return view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff') as HTMLElement;
    };
    const wide = await open(1300);
    expect(wide.querySelector('.lt-ledger-uni')).toBeNull();
    const pairs = [...wide.querySelectorAll('.lt-ledger-pair:not(.lt-ledger-sbs-head)')];
    expect(pairs.length).toBeGreaterThan(0);
    for (const pair of pairs) {
      expect(pair.querySelectorAll('.lt-ledger-cell.is-before')).toHaveLength(1);
      expect(pair.querySelectorAll('.lt-ledger-cell.is-after')).toHaveLength(1);
    }
    expect(wide.querySelector('.lt-ledger-cell.is-before.is-removed')?.textContent).toContain('scrollBy(1)');
    expect(wide.querySelector('.lt-ledger-cell.is-after.is-added')?.textContent).toContain('function move');
    expect(wide.querySelector('.lt-ledger-sbs-label.is-before')?.textContent).toBe('Before');
    expect(wide.querySelector('.lt-ledger-sbs-label.is-after')?.textContent).toBe('After');
    const narrow = await open(600);
    expect(narrow.querySelector('.lt-ledger-sbs')).toBeNull();
    expect(narrow.querySelector('.lt-ledger-uni')).not.toBeNull();
    expect(narrow.querySelectorAll('.lt-ledger-cell')).toHaveLength(0);
  });

  it('keeps a diff that only adds lines in one column, with a new file note, even when wide', async () => {
    const added = ['@@ -0,0 +1,7 @@', ...DRAG_TEXT.split('\n').map((line) => `+${line}`)].join('\n');
    const view = mount(present('117'), { readDiff: async () => ({ ok: true, diff: added, truncated: false, binary: false }) });
    Object.defineProperty(view.el, 'clientWidth', { value: 1300, configurable: true });
    click(view.el, '[data-ledger-diff="drag.scrolls"]');
    await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff')).not.toBeNull());
    const box = view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff') as HTMLElement;
    expect(box.querySelector('.lt-ledger-sbs')).toBeNull();
    expect(box.querySelector('.lt-ledger-uni')).not.toBeNull();
    expect(box.querySelectorAll('.lt-ledger-note.is-new-file')).toHaveLength(1);
    expect(box.querySelector('.lt-ledger-line.is-added')).not.toBeNull();
  });

  it('opens the anchored code in a drawer', async () => {
    const view = mount(present('117'));
    click(view.el, '[data-ledger-code="drag.threshold"]');
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    expect(drawer.hidden).toBe(false);
    expect(drawer.querySelectorAll('.lt-ledger-anchor-btn')).toHaveLength(2);
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-cell.is-anchored')).not.toBeNull());
    expect(drawer.querySelector('.lt-ledger-cell.is-anchored')?.textContent).toContain('DRAG_THRESHOLD');
    click(view.el, '[data-ledger-close]');
    expect(drawer.hidden).toBe(true);
  });

  it('leaves the fact list exactly as it was when the drawer opens, switches anchor and closes', async () => {
    const view = mount(present('117'));
    const page = view.el.querySelector('.lt-ledger-page') as HTMLElement;
    const lists = [...view.el.querySelectorAll('.lt-ledger-facts')];
    const layout = () => [view.el.className, page.className, view.el.getAttribute('style'), page.getAttribute('style')];
    const before = layout();
    click(view.el, '[data-ledger-code="drag.threshold"]');
    expect(layout()).toEqual(before);
    await vi.waitFor(() => expect(view.el.querySelector('.lt-ledger-drawer .lt-ledger-cell')).not.toBeNull());
    click(view.el, '[data-ledger-anchor="1"]');
    expect(layout()).toEqual(before);
    click(view.el, '[data-ledger-close]');
    expect(layout()).toEqual(before);
    expect(view.el.querySelector('.lt-ledger-page')).toBe(page);
    expect([...view.el.querySelectorAll('.lt-ledger-facts')]).toEqual(lists);
    expect(view.el.contains(page)).toBe(true);
  });

  it('keeps side by side for an existing file that only gains lines, with no new file note', async () => {
    const gained = ['@@ -1,3 +1,6 @@', ' export function mountDragScroll(host) {', '   let startX = 0;', '+  function move(ev) {', '+    strip.scrollLeft = startLeft - (ev.clientX - startX);', '+  }', ' }'].join('\n');
    const view = mount(present('117'), { readDiff: async () => ({ ok: true, diff: gained, truncated: false, binary: false }) });
    Object.defineProperty(view.el, 'clientWidth', { value: 1300, configurable: true });
    click(view.el, '[data-ledger-diff="drag.scrolls"]');
    await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff')).not.toBeNull());
    const box = view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff') as HTMLElement;
    expect(box.querySelector('.lt-ledger-sbs')).not.toBeNull();
    expect(box.querySelector('.is-new-file')).toBeNull();
  });

  it('shows lines removed at the end of a file in the drawer', async () => {
    const trimmed = ['@@ -1,8 +1,7 @@', ...DRAG_TEXT.split('\n').map((line) => ` ${line}`), '-  removedAtTheEnd();'].join('\n');
    const view = mount(present('117'), { readDiff: async () => ({ ok: true, diff: trimmed, truncated: false, binary: false }) });
    click(view.el, '[data-ledger-code="drag.threshold"]');
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-cell.is-before.is-removed')).not.toBeNull());
    expect(drawer.querySelector('.lt-ledger-cell.is-before.is-removed')?.textContent).toContain('removedAtTheEnd');
  });

  it('opens a clipped diff on the lines of the anchor, not on lines counted from the changes only', async () => {
    const full = Array.from({ length: 40 }, (_, at) => `const line${at + 1} = ${at + 1};`);
    full[29] = 'export const DRAG_THRESHOLD = 4;';
    const clippedDiff = ['@@ -2,3 +2,3 @@', ' const line2 = 2;', '-const old3 = 3;', '+const line3 = 3;', ' const line4 = 4;', '@@ -28,4 +28,4 @@', ' const line28 = 28;', ' const line29 = 29;', ' export const DRAG_THRESHOLD = 4;', '-const old31 = 31;', '+const line31 = 31;'].join('\n');
    const view = mount(present('117'), {
      readDiff: async (_pr: string, file: string) => ({ ok: true, diff: file === DRAG ? clippedDiff : '', truncated: file === DRAG, binary: false }),
      readFile: async () => ({ ok: true, text: full.join('\n'), truncated: false, binary: false, version: 'branch' }),
    });
    click(view.el, '[data-ledger-code="drag.threshold"]');
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-cell.is-after.is-anchored')).not.toBeNull());
    const anchored = drawer.querySelector('.lt-ledger-cell.is-after.is-anchored') as HTMLElement;
    expect(anchored.textContent).toContain('DRAG_THRESHOLD');
    expect(anchored.querySelector('.lt-ledger-ln')?.textContent).toBe('30');
    expect(drawer.textContent).not.toContain('line2 = 2');
  });

  it('says the lines are beyond what was loaded when the anchor lies past the clipped file', async () => {
    const loaded = Array.from({ length: 10 }, (_, at) => `const line${at + 1} = ${at + 1};`).join('\n');
    const view = mount(present('117'), { readFile: async () => ({ ok: true, text: loaded, truncated: true, binary: false, version: 'branch' }), readDiff: async () => ({ ok: true, diff: '', truncated: false, binary: false }) });
    click(view.el, '[data-ledger-code="drag.threshold"]');
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    await vi.waitFor(() => expect(drawer.textContent).toContain('beyond the part of this file that was loaded'));
    expect(drawer.querySelector('.lt-ledger-line')).toBeNull();
  });

  it('numbers the lines of an unchanged file in the old and the new column alike', async () => {
    const view = mount(present('117'), { readDiff: async () => ({ ok: true, diff: '', truncated: false, binary: false }) });
    click(view.el, '[data-ledger-code="drag.threshold"]');
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-line.is-anchored')).not.toBeNull());
    const anchored = drawer.querySelector('.lt-ledger-line.is-anchored') as HTMLElement;
    expect(anchored.querySelector('.lt-ledger-ln.is-new')?.textContent).toBe('7');
    expect(anchored.querySelector('.lt-ledger-ln.is-old')?.textContent).toBe('7');
  });

  it('starts the drawer below the view bar and closes it with Escape from the list', async () => {
    const grid = document.createElement('div');
    grid.className = 'lt-grid';
    grid.getBoundingClientRect = () => ({ top: 88, bottom: 700, left: 0, right: 0, width: 0, height: 0, x: 0, y: 88, toJSON: () => ({}) });
    document.body.append(grid);
    const view = mount(present('117'));
    grid.append(view.el);
    click(view.el, '[data-ledger-code="drag.threshold"]');
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    expect(drawer.style.top).toBe('88px');
    (view.el.querySelector('[data-ledger-code="drag.threshold"]') as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(drawer.hidden).toBe(true);
  });

  it('floats the drawer over the page instead of making it a grid column', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'lantern-ledger.css'), 'utf8');
    expect(css).toMatch(/\.lt-ledger-drawer \{ position: fixed;/);
    expect(css).not.toContain('has-drawer');
  });

  it('tints added and removed lines in the drawer and numbers them old and new', async () => {
    const view = mount(present('117'));
    click(view.el, '[data-ledger-code="drag.scrolls"]');
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-cell.is-added')).not.toBeNull());
    const removed = drawer.querySelector('.lt-ledger-cell.is-before.is-removed') as HTMLElement;
    expect(removed.querySelector('.lt-ledger-sign')?.textContent).toBe('−');
    expect(removed.querySelector('.lt-ledger-ln')?.textContent).not.toBe('');
    expect(drawer.querySelector('.lt-ledger-cell.is-after.is-added .lt-ledger-sign')?.textContent).toBe('+');
    expect(drawer.querySelector('.lt-ledger-cell.is-context')).not.toBeNull();
  });

  it('opens a diff in place: the list and every other row stay the same nodes, so the scroll cannot move', async () => {
    const view = mount(present('117'));
    const page = view.el.querySelector('.lt-ledger-page') as HTMLElement;
    const lists = [...view.el.querySelectorAll('.lt-ledger-facts')];
    const before = rows(view.el);
    const at = before.findIndex((row) => row.dataset.fact === 'drag.threshold');
    const untouched = (list: HTMLElement[]) => list.filter((_row, i) => i !== at);
    click(view.el, '[data-ledger-diff="drag.threshold"]');
    expect(untouched(rows(view.el))).toEqual(untouched(before));
    await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.threshold"] .lt-ledger-diff')).not.toBeNull());
    expect(rows(view.el).map((row) => row.dataset.fact)).toEqual(before.map((row) => row.dataset.fact));
    expect(untouched(rows(view.el))).toEqual(untouched(before));
    expect([...view.el.querySelectorAll('.lt-ledger-facts')]).toEqual(lists);
    expect(view.el.querySelector('.lt-ledger-page')).toBe(page);
    click(view.el, '[data-ledger-diff="drag.threshold"]');
    expect(untouched(rows(view.el))).toEqual(untouched(before));
    expect(view.el.querySelector('.lt-ledger-diff')).toBeNull();
  });

  it('keeps the focus on the Diff button of the row it opened', async () => {
    const view = mount(present('117'));
    click(view.el, '[data-ledger-diff="drag.scrolls"]');
    expect(document.activeElement).toBe(view.el.querySelector('[data-ledger-diff="drag.scrolls"]'));
    await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff')).not.toBeNull());
    expect(document.activeElement).toBe(view.el.querySelector('[data-ledger-diff="drag.scrolls"]'));
  });

  it('slides the drawer in from the left edge over a dimming backdrop that closes it', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'lantern-ledger.css'), 'utf8');
    const drawerRule = css.match(/\.lt-ledger-drawer \{[^}]*\}/)?.[0] ?? '';
    expect(drawerRule).toMatch(/left: 0;/);
    expect(drawerRule).not.toMatch(/[\s;]right:/);
    expect(css).toMatch(/\.lt-ledger-backdrop \{ position: fixed; inset: 0;[^}]*background: rgba/);
    const view = mount(present('117'));
    const backdrop = view.el.querySelector('.lt-ledger-backdrop') as HTMLElement;
    expect(backdrop.hidden).toBe(true);
    click(view.el, '[data-ledger-code="drag.threshold"]');
    expect(backdrop.hidden).toBe(false);
    backdrop.click();
    expect(backdrop.hidden).toBe(true);
    expect((view.el.querySelector('.lt-ledger-drawer') as HTMLElement).hidden).toBe(true);
  });

  it('closes the drawer and its backdrop with Escape wherever the focus is', () => {
    const view = mount(present('117'));
    click(view.el, '[data-ledger-code="drag.threshold"]');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect((view.el.querySelector('.lt-ledger-drawer') as HTMLElement).hidden).toBe(true);
    expect((view.el.querySelector('.lt-ledger-backdrop') as HTMLElement).hidden).toBe(true);
  });

  it('shows the drawer code as Before and After side by side', async () => {
    const view = mount(present('117'));
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    Object.defineProperty(drawer, 'clientWidth', { value: 900, configurable: true });
    click(view.el, '[data-ledger-code="drag.scrolls"]');
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-sbs')).not.toBeNull());
    expect(drawer.querySelector('.lt-ledger-sbs-label.is-before')?.textContent).toBe('Before');
    expect(drawer.querySelector('.lt-ledger-sbs-label.is-after')?.textContent).toBe('After');
    expect(drawer.querySelector('.lt-ledger-cell.is-before.is-removed')?.textContent).toContain('scrollBy(1)');
    expect(drawer.querySelector('.lt-ledger-cell.is-after.is-added')?.textContent).toContain('function move');
    expect(drawer.querySelector('.lt-ledger-uni')).toBeNull();
    expect(drawer.querySelector('.lt-ledger-note.is-new-file')).toBeNull();
  });

  it('shows the drawer code in one column with old and new numbers when the drawer is narrow', async () => {
    const view = mount(present('117'));
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    Object.defineProperty(drawer, 'clientWidth', { value: 500, configurable: true });
    click(view.el, '[data-ledger-code="drag.scrolls"]');
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-line.is-added')).not.toBeNull());
    expect(drawer.querySelector('.lt-ledger-sbs')).toBeNull();
    expect(drawer.querySelectorAll('.lt-ledger-cell')).toHaveLength(0);
    expect(drawer.querySelector('.lt-ledger-line.is-removed .lt-ledger-ln.is-old')?.textContent).not.toBe('');
    expect(drawer.querySelector('.lt-ledger-line.is-added .lt-ledger-ln.is-new')?.textContent).not.toBe('');
    expect(drawer.querySelector('.lt-ledger-note.is-new-file')).toBeNull();
  });

  const addedDiff = () => ['@@ -0,0 +1,7 @@', ...DRAG_TEXT.split('\n').map((line) => `+${line}`)].join('\n');

  it('shows a new file as Before and After in a wide drawer, with the empty Before column carrying the note', async () => {
    const view = mount(present('117'), { readDiff: async () => ({ ok: true, diff: addedDiff(), truncated: false, binary: false }) });
    click(view.el, '[data-ledger-code="drag.scrolls"]');
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-sbs')).not.toBeNull());
    expect(drawer.querySelector('.lt-ledger-sbs-label.is-before')?.textContent).toBe('Before');
    expect(drawer.querySelector('.lt-ledger-sbs-label.is-after')?.textContent).toBe('After');
    expect(drawer.querySelectorAll('.lt-ledger-note.is-new-file.is-before')).toHaveLength(1);
    expect(drawer.querySelectorAll('.lt-ledger-note.is-new-file')).toHaveLength(1);
    expect(drawer.querySelectorAll('.lt-ledger-cell.is-before.is-blank').length).toBeGreaterThan(0);
    expect(drawer.querySelector('.lt-ledger-cell.is-after.is-added')?.textContent).toContain('mountDragScroll');
    expect(drawer.querySelector('.lt-ledger-uni')).toBeNull();
  });

  it('keeps a new file in one column in a narrow drawer, with the note that there is no earlier version', async () => {
    const view = mount(present('117'), { readDiff: async () => ({ ok: true, diff: addedDiff(), truncated: false, binary: false }) });
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    Object.defineProperty(drawer, 'clientWidth', { value: 500, configurable: true });
    click(view.el, '[data-ledger-code="drag.scrolls"]');
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-line.is-added')).not.toBeNull());
    expect(drawer.querySelector('.lt-ledger-sbs')).toBeNull();
    expect(drawer.querySelectorAll('.lt-ledger-note.is-new-file')).toHaveLength(1);
  });

  it('dims only the review area under the toolbar and leaves the rest clickable', () => {
    const grid = document.createElement('div');
    grid.className = 'lt-grid';
    grid.getBoundingClientRect = () => ({ top: 88, bottom: 700, left: 10, right: 900, width: 890, height: 612, x: 10, y: 88, toJSON: () => ({}) });
    document.body.append(grid);
    const view = mount(present('117'));
    grid.append(view.el);
    click(view.el, '[data-ledger-code="drag.threshold"]');
    const backdrop = view.el.querySelector('.lt-ledger-backdrop') as HTMLElement;
    expect(backdrop.style.top).toBe('88px');
    expect(backdrop.style.left).toBe('10px');
    expect(backdrop.style.right).toBe(`${window.innerWidth - 900}px`);
    expect(backdrop.style.bottom).toBe(`${window.innerHeight - 700}px`);
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    expect(drawer.style.left).toBe('10px');
    expect(drawer.style.bottom).toBe(`${window.innerHeight - 700}px`);
    grid.remove();
  });

  describe('the arrow keys', () => {
    const scrolled = vi.fn();
    const selected = (view: LedgerView) => view.el.querySelector('.lt-ledger-fact.is-selected')?.getAttribute('data-fact');
    const press = (key: string, target: EventTarget = document.body, init: KeyboardEventInit = {}) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
    };

    const realScrollIntoView = Element.prototype.scrollIntoView;

    beforeEach(() => {
      scrolled.mockClear();
      Element.prototype.scrollIntoView = function scrollIntoView(this: Element, arg?: boolean | ScrollIntoViewOptions) {
        scrolled(this, arg);
      };
    });

    afterEach(() => {
      Element.prototype.scrollIntoView = realScrollIntoView;
    });

    it('select the next and the previous fact and scroll that row to the nearest edge', () => {
      const view = mount(present('117'));
      const ids = rows(view.el).map((row) => row.dataset.fact);
      press('ArrowRight');
      expect(selected(view)).toBe(ids[0]);
      press('ArrowRight');
      expect(selected(view)).toBe(ids[1]);
      expect(scrolled).toHaveBeenLastCalledWith(rows(view.el)[1], { block: 'nearest' });
      press('ArrowLeft');
      expect(selected(view)).toBe(ids[0]);
      press('ArrowLeft');
      expect(selected(view)).toBe(ids[0]);
      expect(view.el.querySelectorAll('.lt-ledger-fact.is-selected')).toHaveLength(1);
    });

    it('follow the list as the filters leave it', () => {
      const view = mount(present('117'));
      click(view.el, '[data-ledger-filter="notest"]');
      const ids = rows(view.el).map((row) => row.dataset.fact);
      press('ArrowRight');
      press('ArrowRight');
      expect(selected(view)).toBe(ids[1]);
    });

    it('show the code of the selected fact while the drawer is open', () => {
      const view = mount(present('117'));
      const ids = rows(view.el).map((row) => row.dataset.fact);
      click(view.el, `[data-ledger-code="${ids[0]}"]`);
      const title = view.el.querySelector('.lt-ledger-drawer-fact') as HTMLElement;
      const first = title.textContent;
      press('ArrowRight');
      expect(selected(view)).toBe(ids[1]);
      expect(title.textContent).not.toBe(first);
      press('ArrowLeft');
      expect(title.textContent).toBe(first);
    });

    it('leave the drawer shut when it was shut', () => {
      const view = mount(present('117'));
      press('ArrowRight');
      expect((view.el.querySelector('.lt-ledger-drawer') as HTMLElement).hidden).toBe(true);
    });

    it.each([
      ['a hidden class', (panel: HTMLElement) => panel.classList.add('hidden')],
      ['a hidden attribute', (panel: HTMLElement) => panel.setAttribute('hidden', '')],
      ['an inert ancestor', (panel: HTMLElement) => panel.setAttribute('inert', '')],
    ])('pass through untouched while the ledger sits in a panel with %s', (_name, shut) => {
      const panel = document.createElement('div');
      document.body.append(panel);
      const view = mount(present('117'));
      panel.append(view.el);
      click(view.el, '[data-ledger-code="drag.threshold"]');
      shut(panel);
      const arrow = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
      document.body.dispatchEvent(arrow);
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      document.body.dispatchEvent(escape);
      expect(arrow.defaultPrevented).toBe(false);
      expect(escape.defaultPrevented).toBe(false);
      expect(selected(view)).toBe('drag.threshold');
      expect((view.el.querySelector('.lt-ledger-drawer') as HTMLElement).hidden).toBe(false);
    });

    it('pass through untouched while a Project section is open over the ledger', () => {
      const view = mount(present('117'));
      click(view.el, '[data-ledger-code="drag.threshold"]');
      const overlay = document.createElement('section');
      overlay.className = 'lt-overlay';
      document.body.append(overlay);
      const arrow = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
      document.body.dispatchEvent(arrow);
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      document.body.dispatchEvent(escape);
      expect(arrow.defaultPrevented).toBe(false);
      expect(escape.defaultPrevented).toBe(false);
      expect(selected(view)).toBe('drag.threshold');
      expect((view.el.querySelector('.lt-ledger-drawer') as HTMLElement).hidden).toBe(false);
      overlay.hidden = true;
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      expect((view.el.querySelector('.lt-ledger-drawer') as HTMLElement).hidden).toBe(true);
    });

    it('do nothing while the focus is in a text input or an editor', () => {
      const view = mount(present('117'));
      const input = document.createElement('input');
      const editable = document.createElement('div');
      Object.defineProperty(editable, 'isContentEditable', { value: true });
      document.body.append(input, editable);
      press('ArrowRight', input);
      press('ArrowRight', editable);
      press('ArrowRight', document.body, { shiftKey: true });
      expect(selected(view)).toBeUndefined();
      expect(scrolled).not.toHaveBeenCalled();
    });
  });

  it('shows one error line for a file that cannot be read, and draws nothing else', () => {
    const view = mount({ present: true, ok: false, error: 'line 2: cannot read "x"' });
    expect(view.el.querySelectorAll('.lt-ledger-error')).toHaveLength(1);
    expect(view.el.querySelector('.lt-ledger-error')?.textContent).toContain('cannot read "x"');
    expect(rows(view.el)).toHaveLength(0);
  });

  it('draws nothing when the pull request has no facts', () => {
    const view = mount({ present: false });
    expect(view.el.querySelector('.lt-ledger-page')?.children).toHaveLength(0);
  });
});

describe('the Ledger entry in the pull request view', () => {
  const NODES = [node('src/a.ts', 'service')];

  function open(read: LedgerRead) {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const view = mountLanternView(root, mapOf({ nodes: NODES, prs: [pr('117', { files: [{ path: 'src/a.ts', kind: 'modified', mapped: true }] })] }), {
      pr: '117',
      project: '/demo',
      readPrFacts: async () => read,
      readPrDiff: diffOf,
      readPrFile: fileOf,
    });
    views.push(view);
    return root;
  }

  it('adds a Ledger view next to Flow when the profile gave facts, and opens it', async () => {
    const root = open(present('117'));
    await vi.waitFor(() => expect(root.querySelector('[data-view="ledger"]')).not.toBeNull());
    click(root, '[data-view="ledger"]');
    expect(root.querySelectorAll('.lt-ledger-fact')).toHaveLength(11);
    expect((root.querySelector('.lt-ledger-host') as HTMLElement).hidden).toBe(false);
    expect((root.querySelector('.lt-pixi-host') as HTMLElement).hidden).toBe(true);
    expect(root.querySelector('[data-view="ledger"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('[data-view="files"]')?.getAttribute('aria-pressed')).toBe('false');
    click(root, '[data-view="files"]');
    expect((root.querySelector('.lt-ledger-host') as HTMLElement).hidden).toBe(true);
    expect((root.querySelector('.lt-pixi-host') as HTMLElement).hidden).toBe(false);
  });

  it('takes the whole review area in Ledger mode and gives the guide panel and the diff pane back on Files', async () => {
    const root = open(present('117'));
    await vi.waitFor(() => expect(root.querySelector('[data-view="ledger"]')).not.toBeNull());
    const side = root.querySelector('.lt-side:not(.lt-overview)') as HTMLElement;
    const pane = root.querySelector('.lt-review') as HTMLElement;
    const grid = root.querySelector('.lt-grid') as HTMLElement;
    expect(side.hidden).toBe(false);
    expect(pane.hidden).toBe(false);
    click(root, '[data-view="ledger"]');
    expect(side.hidden).toBe(true);
    expect(pane.hidden).toBe(true);
    expect(grid.classList.contains('lt-ledger-only')).toBe(true);
    expect((root.querySelector('.lt-ledger-host') as HTMLElement).hidden).toBe(false);
    click(root, '[data-view="files"]');
    expect(side.hidden).toBe(false);
    expect(pane.hidden).toBe(false);
    expect(grid.classList.contains('lt-ledger-only')).toBe(false);
  });

  it('shows the ledger even when the person hid the graph region', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'lantern-ledger.css'), 'utf8');
    expect(css).toMatch(/\.lt-ledger-only > \.lt-main\.lt-region-off \{ display: flex !important; \}/);
  });

  it('keeps the pull request number, state, title and purpose in the ledger itself', async () => {
    const root = open(present('117'));
    await vi.waitFor(() => expect(root.querySelector('[data-view="ledger"]')).not.toBeNull());
    click(root, '[data-view="ledger"]');
    expect(root.querySelector('.lt-ledger-number')?.textContent).toBe('#117');
    expect(root.querySelector('.lt-ledger-id .pr-badge')?.textContent).toBe('open');
    expect(root.querySelector('.lt-ledger-title')?.textContent).toBeTruthy();
    expect(root.querySelector('.lt-ledger-purpose')?.textContent).toBeTruthy();
  });

  it('shows no Ledger view when the profile is not dev, so the facts file is not read', async () => {
    const root = open({ present: false });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(root.querySelector('[data-view="ledger"]')).toBeNull();
    expect(root.querySelector('.lt-ledger-fact')).toBeNull();
  });

  it('still draws the review screen when the facts reader throws at once', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const view = mountLanternView(root, mapOf({ nodes: NODES, prs: [pr('117', { files: [{ path: 'src/a.ts', kind: 'modified', mapped: true }] })] }), {
      pr: '117',
      readPrFacts: () => {
        throw new TypeError('not a function');
      },
    });
    views.push(view);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(root.querySelector('[data-view="files"]')).not.toBeNull();
    expect(root.querySelector('[data-view="ledger"]')).toBeNull();
  });

  it('shows the one error line inside the view for a malformed file', async () => {
    const root = open({ present: true, ok: false, error: 'line 3: unknown block "x"' });
    await vi.waitFor(() => expect(root.querySelector('[data-view="ledger"]')).not.toBeNull());
    click(root, '[data-view="ledger"]');
    expect(root.querySelector('.lt-ledger-error')?.textContent).toContain('unknown block');
  });
});
