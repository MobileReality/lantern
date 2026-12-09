// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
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
      const mark = row.querySelector('.lt-ledger-verify') as HTMLElement;
      expect(mark.textContent).toBe('');
      expect(mark.querySelector('svg')).not.toBeNull();
      expect(mark.getAttribute('aria-pressed')).toBe('false');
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
    const mark = () => view.el.querySelector('[data-ledger-verify="drag.scrolls"]') as HTMLElement;
    expect(mark().textContent).toBe('');
    expect(mark().getAttribute('aria-pressed')).toBe('true');
    expect(mark().dataset.icon).toBe('done');
    expect(view.el.querySelector('[data-ledger-filter="todo"] .lt-ledger-filter-n')?.textContent).toBe('10');
    const again = mount(present('117'));
    expect(again.el.querySelector('.lt-ledger-verified')?.textContent).toBe('1/11 verified');
    const other = mount(present('117'), { project: '/elsewhere' });
    expect(other.el.querySelector('.lt-ledger-verified')?.textContent).toBe('0/11 verified');
    click(view.el, '[data-ledger-verify="drag.scrolls"]');
    expect(mark().getAttribute('aria-pressed')).toBe('false');
    expect(mark().dataset.icon).toBe('open');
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

  it.each([1300, 600])('draws the inline diff as one unified column in a ledger %i px wide', async (px) => {
    const view = mount(present('117'));
    Object.defineProperty(view.el, 'clientWidth', { value: px, configurable: true });
    click(view.el, '[data-ledger-diff="drag.scrolls"]');
    await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff')).not.toBeNull());
    const box = view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff') as HTMLElement;
    expect(box.querySelector('.lt-ledger-uni')).not.toBeNull();
    expect(box.querySelector('.lt-ledger-sbs, .lt-ledger-pair, .lt-ledger-cell, .lt-ledger-sbs-label')).toBeNull();
    expect(box.querySelector('.lt-ledger-line.is-removed')?.textContent).toContain('scrollBy(1)');
    expect(box.querySelector('.lt-ledger-line.is-added')?.textContent).toContain('function move');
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
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-line.is-anchored')).not.toBeNull());
    expect(drawer.querySelector('.lt-ledger-line.is-anchored')?.textContent).toContain('DRAG_THRESHOLD');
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
    await vi.waitFor(() => expect(view.el.querySelector('.lt-ledger-drawer .lt-ledger-line')).not.toBeNull());
    click(view.el, '[data-ledger-anchor="1"]');
    expect(layout()).toEqual(before);
    click(view.el, '[data-ledger-close]');
    expect(layout()).toEqual(before);
    expect(view.el.querySelector('.lt-ledger-page')).toBe(page);
    expect([...view.el.querySelectorAll('.lt-ledger-facts')]).toEqual(lists);
    expect(view.el.contains(page)).toBe(true);
  });

  it('keeps an existing file that only gains lines in one column, with no new file note', async () => {
    const gained = ['@@ -1,3 +1,6 @@', ' export function mountDragScroll(host) {', '   let startX = 0;', '+  function move(ev) {', '+    strip.scrollLeft = startLeft - (ev.clientX - startX);', '+  }', ' }'].join('\n');
    const view = mount(present('117'), { readDiff: async () => ({ ok: true, diff: gained, truncated: false, binary: false }) });
    Object.defineProperty(view.el, 'clientWidth', { value: 1300, configurable: true });
    click(view.el, '[data-ledger-diff="drag.scrolls"]');
    await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff')).not.toBeNull());
    const box = view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff') as HTMLElement;
    expect(box.querySelector('.lt-ledger-sbs')).toBeNull();
    expect(box.querySelector('.lt-ledger-uni')).not.toBeNull();
    expect(box.querySelector('.is-new-file')).toBeNull();
  });

  it('shows lines removed at the end of a file in the drawer', async () => {
    const trimmed = ['@@ -1,8 +1,7 @@', ...DRAG_TEXT.split('\n').map((line) => ` ${line}`), '-  removedAtTheEnd();'].join('\n');
    const view = mount(present('117'), { readDiff: async () => ({ ok: true, diff: trimmed, truncated: false, binary: false }) });
    click(view.el, '[data-ledger-code="drag.threshold"]');
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-line.is-removed')).not.toBeNull());
    expect(drawer.querySelector('.lt-ledger-line.is-removed')?.textContent).toContain('removedAtTheEnd');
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
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-line.is-anchored')).not.toBeNull());
    const anchored = drawer.querySelector('.lt-ledger-line.is-anchored') as HTMLElement;
    expect(anchored.textContent).toContain('DRAG_THRESHOLD');
    expect(anchored.querySelector('.lt-ledger-ln.is-new')?.textContent).toBe('30');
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
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-line.is-added')).not.toBeNull());
    const removed = drawer.querySelector('.lt-ledger-line.is-removed') as HTMLElement;
    expect(removed.querySelector('.lt-ledger-sign')?.textContent).toBe('−');
    expect(removed.querySelector('.lt-ledger-ln.is-old')?.textContent).not.toBe('');
    expect(drawer.querySelector('.lt-ledger-line.is-added .lt-ledger-sign')?.textContent).toBe('+');
    expect(drawer.querySelector('.lt-ledger-line.is-added .lt-ledger-ln.is-new')?.textContent).not.toBe('');
    expect(drawer.querySelector('.lt-ledger-line.is-context')).not.toBeNull();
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

  it.each([900, 500])('shows the drawer code in one column with old and new numbers when the drawer is %i px wide', async (px) => {
    const view = mount(present('117'));
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    Object.defineProperty(drawer, 'clientWidth', { value: px, configurable: true });
    click(view.el, '[data-ledger-code="drag.scrolls"]');
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-line.is-added')).not.toBeNull());
    expect(drawer.querySelector('.lt-ledger-sbs, .lt-ledger-pair, .lt-ledger-cell, .lt-ledger-sbs-label')).toBeNull();
    expect(drawer.querySelector('.lt-ledger-line.is-removed')?.textContent).toContain('scrollBy(1)');
    expect(drawer.querySelector('.lt-ledger-line.is-removed .lt-ledger-ln.is-old')?.textContent).not.toBe('');
    expect(drawer.querySelector('.lt-ledger-line.is-added .lt-ledger-ln.is-new')?.textContent).not.toBe('');
    expect(drawer.querySelector('.lt-ledger-note.is-new-file')).toBeNull();
  });

  const addedDiff = () => ['@@ -0,0 +1,7 @@', ...DRAG_TEXT.split('\n').map((line) => `+${line}`)].join('\n');

  it.each([900, 500])('keeps a new file in one column in a drawer %i px wide, with the note that there is no earlier version', async (px) => {
    const view = mount(present('117'), { readDiff: async () => ({ ok: true, diff: addedDiff(), truncated: false, binary: false }) });
    const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    Object.defineProperty(drawer, 'clientWidth', { value: px, configurable: true });
    click(view.el, '[data-ledger-code="drag.scrolls"]');
    await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-line.is-added')).not.toBeNull());
    expect(drawer.querySelector('.lt-ledger-sbs, .lt-ledger-cell')).toBeNull();
    expect(drawer.querySelectorAll('.lt-ledger-note.is-new-file')).toHaveLength(1);
  });

  it('has no side-by-side layout, wide threshold or resize observer left in the source', () => {
    const lib = path.join(__dirname, '..', 'src', 'renderer');
    const source = ['lib/lanternledgerview.ts', 'lib/lanternledgercode.ts', 'lib/lanternledgerlines.ts', 'lantern-ledger.css'].map((file) => fs.readFileSync(path.join(lib, file), 'utf8')).join('\n');
    expect(source).not.toMatch(/lt-ledger-sbs|lt-ledger-cell|lt-ledger-pair|WIDE_DIFF_MIN|WIDE_DRAWER_MIN|ResizeObserver|sideBySideEl/);
  });

  describe('the behaviour card of the drawer', () => {
    const card = (view: LedgerView) => view.el.querySelector('.lt-ledger-drawer .lt-ledger-drawer-fact') as HTMLElement;

    it('shows the Before and After of the selected fact at the top, as the fact row does', () => {
      const view = mount(present('117'));
      click(view.el, '[data-ledger-code="drag.threshold"]');
      const row = view.el.querySelector('[data-fact="drag.threshold"]') as HTMLElement;
      expect(card(view).querySelector('.lt-ledger-was .lt-ledger-label')?.textContent).toBe('Before');
      expect(card(view).querySelector('.lt-ledger-arrow')?.textContent).toBe('→');
      expect(card(view).querySelector('.lt-ledger-now .lt-ledger-label')?.textContent).toBe('After');
      expect(card(view).querySelector('.lt-ledger-was')?.textContent).toBe(row.querySelector('.lt-ledger-was')?.textContent);
      expect(card(view).querySelector('.lt-ledger-now')?.textContent).toBe(row.querySelector('.lt-ledger-now')?.textContent);
      expect(card(view).querySelector('.lt-ledger-delta')?.className).toBe(row.querySelector('.lt-ledger-delta')?.className);
      const body = view.el.querySelector('.lt-ledger-drawer-body') as HTMLElement;
      expect(view.el.querySelector('.lt-ledger-drawer')?.firstElementChild?.contains(card(view))).toBe(true);
      expect(body.contains(card(view))).toBe(false);
    });

    it('follows the arrow keys to the next and the previous fact', () => {
      const realScroll = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = () => {};
      onTestFinished(() => {
        Element.prototype.scrollIntoView = realScroll;
      });
      const view = mount(present('117'));
      const ids = rows(view.el).map((row) => row.dataset.fact as string);
      const sayOf = (id: string) => view.el.querySelector(`[data-fact="${id}"] .lt-ledger-now`)?.textContent;
      const wasOf = (id: string) => view.el.querySelector(`[data-fact="${id}"] .lt-ledger-was`)?.textContent;
      click(view.el, `[data-ledger-code="${ids[0]}"]`);
      expect(card(view).querySelector('.lt-ledger-now')?.textContent).toBe(sayOf(ids[0]));
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      expect(card(view).querySelector('.lt-ledger-now')?.textContent).toBe(sayOf(ids[1]));
      expect(card(view).querySelector('.lt-ledger-was')?.textContent).toBe(wasOf(ids[1]));
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
      expect(card(view).querySelector('.lt-ledger-now')?.textContent).toBe(sayOf(ids[0]));
    });
  });

  describe('motion', () => {
    const real = window.matchMedia;
    const realAnimate = Element.prototype.animate;
    const prefers = (reduce: boolean) => {
      window.matchMedia = ((query: string) => ({ matches: reduce && query.includes('reduce'), media: query }) as MediaQueryList) as typeof window.matchMedia;
    };
    const drawerOf = (view: LedgerView) => view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
    const backdropOf = (view: LedgerView) => view.el.querySelector('.lt-ledger-backdrop') as HTMLElement;

    beforeEach(() => {
      Element.prototype.animate = (() => ({})) as unknown as typeof Element.prototype.animate;
    });

    afterEach(() => {
      window.matchMedia = real;
      Element.prototype.animate = realAnimate;
      vi.useRealTimers();
    });

    it('slides the drawer and fades its backdrop when motion is allowed', () => {
      prefers(false);
      const view = mount(present('117'));
      click(view.el, '[data-ledger-code="drag.threshold"]');
      expect(drawerOf(view).classList.contains('is-animated')).toBe(true);
      expect(backdropOf(view).classList.contains('is-animated')).toBe(true);
      const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'lantern-ledger.css'), 'utf8');
      expect(css).toMatch(/\.lt-ledger-drawer\.is-animated\[hidden\] \{[^}]*translateX\(-100%\)/);
      expect(css).toMatch(/\.lt-ledger-backdrop\.is-animated\[hidden\] \{[^}]*opacity: 0/);
      expect(css).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*\.lt-ledger-drawer\.is-animated[\s\S]*transition: none/);
    });

    it('applies no animation class to the drawer or the diff under reduced motion', async () => {
      prefers(true);
      const view = mount(present('117'));
      click(view.el, '[data-ledger-code="drag.threshold"]');
      expect(drawerOf(view).classList.contains('is-animated')).toBe(false);
      expect(backdropOf(view).classList.contains('is-animated')).toBe(false);
      click(view.el, '[data-ledger-close]');
      expect(drawerOf(view).classList.contains('is-animated')).toBe(false);
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      await vi.waitFor(() => expect(view.el.querySelector('.lt-ledger-diff-wrap')).not.toBeNull());
      expect(view.el.querySelector('.lt-ledger-diff-wrap.is-entering')).toBeNull();
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      expect(view.el.querySelector('.lt-ledger-diff')).toBeNull();
    });

    it('closes the drawer for the tab order and for the keys at once, and animates it out', () => {
      prefers(false);
      const view = mount(present('117'));
      click(view.el, '[data-ledger-code="drag.threshold"]');
      expect(drawerOf(view).hasAttribute('inert')).toBe(false);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      expect(drawerOf(view).hidden).toBe(true);
      expect(drawerOf(view).hasAttribute('inert')).toBe(true);
      expect(backdropOf(view).hidden).toBe(true);
      expect(drawerOf(view).classList.contains('is-animated')).toBe(true);
    });

    it('expands a diff with an entering class and collapses it through a closing class before removing it', async () => {
      prefers(false);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const view = mount(present('117'));
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff-wrap.is-entering')).not.toBeNull());
      expect(view.el.querySelector('.lt-ledger-diff-wrap > .lt-ledger-diff')).not.toBeNull();
      expect(view.el.querySelector('.lt-ledger-diff-wrap.is-clipped')).not.toBeNull();
      vi.advanceTimersByTime(400);
      expect(view.el.querySelector('.lt-ledger-diff-wrap.is-clipped')).toBeNull();
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      const wrap = view.el.querySelector('.lt-ledger-diff-wrap') as HTMLElement;
      expect(wrap.classList.contains('is-closing')).toBe(true);
      expect(view.el.querySelector('[data-ledger-diff="drag.scrolls"]')?.getAttribute('aria-expanded')).toBe('true');
      vi.advanceTimersByTime(400);
      expect(view.el.querySelector('.lt-ledger-diff-wrap')).toBeNull();
      expect(view.el.querySelector('[data-ledger-diff="drag.scrolls"]')?.getAttribute('aria-expanded')).toBe('false');
    });
    it('animates a diff open again from the cache like the first time', async () => {
      prefers(false);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const view = mount(present('117'));
      const wrapOf = () => view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff-wrap');
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      await vi.waitFor(() => expect(wrapOf()?.classList.contains('is-entering')).toBe(true));
      vi.advanceTimersByTime(400);
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      vi.advanceTimersByTime(400);
      expect(wrapOf()).toBeNull();
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      expect(wrapOf()?.classList.contains('is-entering')).toBe(true);
      expect(wrapOf()?.classList.contains('is-clipped')).toBe(true);
    });

    it('does not pull focus back to the Diff button after the user moved it elsewhere', async () => {
      prefers(false);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const view = mount(present('117'));
      const input = document.createElement('input');
      document.body.append(input);
      const diffButton = () => view.el.querySelector('[data-ledger-diff="drag.scrolls"]') as HTMLElement;
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff-wrap')).not.toBeNull());
      vi.advanceTimersByTime(400);
      diffButton().focus();
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      input.focus();
      vi.advanceTimersByTime(400);
      expect(view.el.querySelector('.lt-ledger-diff-wrap')).toBeNull();
      expect(document.activeElement).toBe(input);
    });

    it('keeps focus where the user moved it while the diff was still loading', async () => {
      let release: (value: PrFileDiff) => void = () => {};
      const held = new Promise<PrFileDiff>((resolve) => { release = resolve; });
      const view = mount(present('117'), { readDiff: () => held });
      const input = document.createElement('input');
      document.body.append(input);
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      input.focus();
      release({ ok: true, diff: DRAG_DIFF, truncated: false, binary: false });
      await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff')).not.toBeNull());
      expect(document.activeElement).toBe(input);
    });

    it('puts focus back on the Diff button when the user left it there', async () => {
      prefers(false);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const view = mount(present('117'));
      const diffButton = () => view.el.querySelector('[data-ledger-diff="drag.scrolls"]') as HTMLElement;
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff-wrap')).not.toBeNull());
      vi.advanceTimersByTime(400);
      diffButton().focus();
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      vi.advanceTimersByTime(400);
      expect(document.activeElement).toBe(diffButton());
    });
  });

  describe('Expand all diffs', () => {
    const toggle = (view: LedgerView) => view.el.querySelector('[data-ledger-expand]') as HTMLButtonElement;
    const openIds = (view: LedgerView) => [...view.el.querySelectorAll('.lt-ledger-fact')].filter((row) => row.querySelector('.lt-ledger-diff-btn[aria-expanded="true"]')).map((row) => (row as HTMLElement).dataset.fact);

    it('shows no hover state on the disabled button', () => {
      const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'lantern-ledger.css'), 'utf8');
      expect(css).toMatch(/\.lt-ledger-group-btn:hover:not\(:disabled\) \{/);
      expect(css).not.toMatch(/\.lt-ledger-group-btn:hover \{/);
    });

    it('sits in the control bar beside the grouping control, in its style', () => {
      const view = mount(present('117'));
      const bar = view.el.querySelector('.lt-ledger-summary') as HTMLElement;
      expect(bar.contains(toggle(view))).toBe(true);
      expect(toggle(view).textContent).toBe('Expand all diffs');
      expect(toggle(view).closest('.lt-ledger-grouping')).not.toBeNull();
      expect(toggle(view).classList.contains('lt-ledger-group-btn')).toBe(true);
    });

    it('opens the diff of every visible fact, loading each lazily, and closes them again', async () => {
      const readDiff = vi.fn(diffOf);
      const view = mount(present('117'), { readDiff });
      const ids = rows(view.el).map((row) => row.dataset.fact);
      expect(readDiff).not.toHaveBeenCalled();
      click(view.el, '[data-ledger-expand]');
      await vi.waitFor(() => expect(view.el.querySelectorAll('.lt-ledger-diff').length).toBeGreaterThan(0));
      expect(openIds(view)).toEqual(ids);
      expect(readDiff).toHaveBeenCalled();
      expect(toggle(view).textContent).toBe('Collapse all diffs');
      click(view.el, '[data-ledger-expand]');
      expect(openIds(view)).toEqual([]);
      expect(view.el.querySelector('.lt-ledger-diff')).toBeNull();
      expect(toggle(view).textContent).toBe('Expand all diffs');
    });

    it('acts only on the facts the filters leave and leaves the others alone', async () => {
      const view = mount(present('117'));
      click(view.el, '[data-ledger-diff="drag.scrolls"]');
      await vi.waitFor(() => expect(view.el.querySelector('[data-fact="drag.scrolls"] .lt-ledger-diff')).not.toBeNull());
      click(view.el, '[data-ledger-filter="notest"]');
      const visible = rows(view.el).map((row) => row.dataset.fact);
      expect(visible.length).toBeLessThan(11);
      expect(visible).not.toContain('drag.scrolls');
      click(view.el, '[data-ledger-expand]');
      await vi.waitFor(() => expect(view.el.querySelectorAll('.lt-ledger-diff')).toHaveLength(visible.length));
      expect(openIds(view)).toEqual(visible);
      click(view.el, '[data-ledger-expand]');
      expect(openIds(view)).toEqual([]);
      click(view.el, '[data-ledger-clear]');
      expect(openIds(view)).toEqual(['drag.scrolls']);
      expect(toggle(view).textContent).toBe('Expand all diffs');
    });

    it('follows the grouping and says Collapse all diffs once every visible diff is open by hand', async () => {
      const view = mount(present('117'));
      click(view.el, '[data-ledger-filter="notest"]');
      const visible = rows(view.el).map((row) => row.dataset.fact as string);
      for (const id of visible) click(view.el, `[data-ledger-diff="${id}"]`);
      expect(toggle(view).textContent).toBe('Collapse all diffs');
      click(view.el, '[data-ledger-group="where"]');
      expect(toggle(view).textContent).toBe('Collapse all diffs');
      await vi.waitFor(() => expect(view.el.querySelectorAll('.lt-ledger-diff')).toHaveLength(visible.length));
    });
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

  it('adds a Ledger view next to Flow when the pull request has facts, and opens it', async () => {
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

  it('shows no Ledger view for a pull request without a facts file', async () => {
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
