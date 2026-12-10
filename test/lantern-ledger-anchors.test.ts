// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseFacts } from '../src/main/lantern-facts-parse';
import type { PrFileDiff } from '../src/main/lantern-prdiff';
import type { PrFile } from '../src/main/lantern-prfile';
import type { LedgerRead } from '../src/shared/lantern-facts';
import { createLedgerView } from '../src/renderer/lib/lanternledgerview';
import type { LedgerView } from '../src/renderer/lib/lanternledgerview';

const mounted: LedgerView[] = [];

function read(...anchors: string[]): LedgerRead {
  const text = ['lantern-facts 1', '# 9', '#title Tidy up', '#branch feat/tidy', '', 'fact ~ tidy.rule rules domain agent app', '#say The rule still holds.', '#was It held before too.', '#why Because.', ...anchors].join('\n');
  const res = parseFacts(text);
  if (!res.doc) throw new Error(res.error);
  return { present: true, ok: true, doc: res.doc };
}

const lines = (...rows: string[]) => rows.join('\n');
const okDiff = (diff: string, extra: Partial<PrFileDiff> = {}): PrFileDiff => ({ ok: true, diff, truncated: false, binary: false, ...extra });
const okFile = (text: string, extra: Partial<PrFile> = {}): PrFile => ({ ok: true, text, truncated: false, binary: false, version: 'branch', ...extra });

function mount(read: LedgerRead, readers: { diff: (path: string) => PrFileDiff; file: (path: string) => PrFile }) {
  const view = createLedgerView({ pr: '9', project: '/demo', readDiff: async (_pr, path) => readers.diff(path), readFile: async (_pr, path) => readers.file(path) });
  mounted.push(view);
  document.body.append(view.el);
  view.show(read);
  return view;
}

const click = (root: ParentNode, selector: string) => (root.querySelector(selector) as HTMLElement).click();

async function openDiff(view: LedgerView) {
  click(view.el, '[data-ledger-diff="tidy.rule"]');
  await vi.waitFor(() => expect(view.el.querySelector('[data-fact="tidy.rule"] .lt-ledger-diff')).not.toBeNull());
  return view.el.querySelector('[data-fact="tidy.rule"] .lt-ledger-diff') as HTMLElement;
}

async function openDrawer(view: LedgerView) {
  click(view.el, '[data-ledger-code="tidy.rule"]');
  const drawer = view.el.querySelector('.lt-ledger-drawer') as HTMLElement;
  await vi.waitFor(() => expect(drawer.querySelector('.lt-ledger-code')?.textContent).not.toContain('Loading the code'));
  return drawer;
}

const textOf = (rows: Element[]) => rows.map((row) => row.querySelector('.lt-ledger-src')?.textContent);

afterEach(() => {
  mounted.splice(0).forEach((v) => { v.dispose(); });
  document.body.replaceChildren();
});

const GONE_TEXT = lines('export function vanish() {', '  return 1;', '}', '', 'export const kept = 2;');
const GONE_DIFF = lines('diff --git a/src/gone.ts b/src/gone.ts', 'deleted file mode 100644', '--- a/src/gone.ts', '+++ /dev/null', '@@ -1,5 +0,0 @@', ...GONE_TEXT.split('\n').map((l) => `-${l}`));

describe('a file the pull request removes', () => {
  const readers = { diff: () => okDiff(GONE_DIFF), file: () => okFile(GONE_TEXT, { version: 'before' }) };

  it('shows the removed lines of a symbol in the drawer instead of saying it is not in the file', async () => {
    const view = mount(read('@ src/gone.ts#vanish'), readers);
    const drawer = await openDrawer(view);
    expect(drawer.textContent).not.toContain('is not in this file');
    expect(textOf([...drawer.querySelectorAll('.lt-ledger-line.is-anchored')])).toEqual(['export function vanish() {', '  return 1;', '}']);
    expect(drawer.querySelectorAll('.lt-ledger-line.is-removed').length).toBeGreaterThanOrEqual(3);
  });

  it('shows the removed lines of a symbol in the Diff', async () => {
    const view = mount(read('@ src/gone.ts#vanish'), readers);
    const box = await openDiff(view);
    expect(textOf([...box.querySelectorAll('.lt-ledger-line.is-removed')])).toContain('export function vanish() {');
    expect(box.textContent).not.toContain('do not touch the anchors');
  });

  it('shows every removed line for a whole-file anchor, in the drawer and in the Diff', async () => {
    const view = mount(read('@ src/gone.ts'), readers);
    const box = await openDiff(view);
    expect(box.querySelectorAll('.lt-ledger-line.is-removed').length).toBeGreaterThanOrEqual(5);
    const drawer = await openDrawer(view);
    expect(drawer.querySelectorAll('.lt-ledger-line.is-removed').length).toBeGreaterThanOrEqual(5);
  });

  it('finds the symbol in the real old text when the diff of the removed file was cut short', async () => {
    const view = mount(read('@ src/gone.ts#kept'), { diff: () => okDiff(lines('@@ -1,2 +0,0 @@', '-export function vanish() {', '-  return 1;'), { truncated: true }), file: () => okFile(GONE_TEXT, { version: 'before' }) });
    const drawer = await openDrawer(view);
    expect(drawer.textContent).toContain('export const kept = 2;');
    expect(drawer.textContent).not.toContain('is not in this file');
  });
});

describe('a symbol that only exists on removed lines of a file that stays', () => {
  const NEW = lines('export const keep = 1;', '', 'export const other = 2;');
  const DIFF = lines('@@ -1,6 +1,3 @@', ' export const keep = 1;', '-export function legacy() {', '-  return 1;', '-}', ' ', ' export const other = 2;');
  const readers = { diff: () => okDiff(DIFF), file: () => okFile(NEW) };

  it('shows the removed lines in the drawer', async () => {
    const view = mount(read('@ src/stays.ts#legacy'), readers);
    const drawer = await openDrawer(view);
    expect(drawer.textContent).not.toContain('is not in this file');
    expect(textOf([...drawer.querySelectorAll('.lt-ledger-line.is-removed')])).toEqual(['export function legacy() {', '  return 1;', '}']);
  });

  it('shows the removed lines in the Diff', async () => {
    const view = mount(read('@ src/stays.ts#legacy'), readers);
    const box = await openDiff(view);
    expect(textOf([...box.querySelectorAll('.lt-ledger-line.is-removed')])).toEqual(['export function legacy() {', '  return 1;', '}']);
  });
});

describe('a diff that was cut down to its hunks', () => {
  const REAL = Array.from({ length: 60 }, (_, at) => `const line${at + 1} = ${at + 1};`);
  REAL[0] = 'export const first = 1;';
  REAL[49] = 'export function target() {';
  REAL[50] = '  return 51;';
  REAL[51] = '}';
  const HUNKS = lines(
    '@@ -1,3 +1,3 @@',
    ' export const first = 1;',
    '-const old2 = 2;',
    '+const line2 = 2;',
    ' const line3 = 3;',
    '@@ -49,4 +49,4 @@',
    ' const line49 = 49;',
    ' export function target() {',
    '-  return 50;',
    '+  return 51;',
    ' }',
  );

  it('reads the symbol from the real file, not from the hunks joined together', async () => {
    const view = mount(read('@ src/big.ts#target'), { diff: () => okDiff(HUNKS, { partial: true }), file: () => okFile(REAL.join('\n')) });
    const box = await openDiff(view);
    expect(textOf([...box.querySelectorAll('.lt-ledger-line.is-added')])).toEqual(['  return 51;']);
    expect(textOf([...box.querySelectorAll('.lt-ledger-line.is-removed')])).toEqual(['  return 50;']);
    expect(box.textContent).not.toContain('do not touch the anchors');
  });

  it('opens the drawer on the real lines around the symbol, numbered from the real file', async () => {
    const view = mount(read('@ src/big.ts#target'), { diff: () => okDiff(HUNKS, { partial: true }), file: () => okFile(REAL.join('\n')) });
    const drawer = await openDrawer(view);
    const anchored = drawer.querySelector('.lt-ledger-line.is-anchored') as HTMLElement;
    expect(anchored.textContent).toContain('export function target() {');
    expect(anchored.querySelector('.lt-ledger-ln.is-new')?.textContent).toBe('50');
    expect(drawer.textContent).toContain('const line53 = 53;');
  });

  it('does not say the symbol is absent when the part of the file that holds it was not loaded', async () => {
    const loaded = REAL.slice(0, 20).join('\n');
    const firstHunk = HUNKS.split('\n').slice(0, 5).join('\n');
    const view = mount(read('@ src/big.ts#target'), { diff: () => okDiff(firstHunk, { truncated: true }), file: () => okFile(loaded, { truncated: true }) });
    const drawer = await openDrawer(view);
    expect(drawer.textContent).toContain('beyond the part of this file that was loaded');
    expect(drawer.textContent).not.toContain('is not in this file');
    const box = await openDiff(view);
    expect(box.textContent).toContain('was not loaded');
    expect(box.textContent).not.toContain('do not touch the anchors');
  });

  it('still says a symbol is not in a file that was read in full', async () => {
    const view = mount(read('@ src/big.ts#missing'), { diff: () => okDiff(HUNKS, { partial: true }), file: () => okFile(REAL.join('\n')) });
    const drawer = await openDrawer(view);
    expect(drawer.textContent).toContain('The symbol missing is not in this file.');
  });
});

describe('a diff cut at its line cap while the file was read in full', () => {
  const REAL = Array.from({ length: 1500 }, (_, at) => `const line${at + 1} = ${at + 1};`);
  REAL[1399] = 'export function target() {';
  const FIRST_HUNK = lines('@@ -1,3 +1,3 @@', ' const line1 = 1;', '-const old2 = 2;', '+const line2 = 2;', ' const line3 = 3;');

  it('says the changes were not loaded instead of saying they do not touch the anchors', async () => {
    const view = mount(read('@ src/big.ts#target'), { diff: () => okDiff(FIRST_HUNK, { truncated: true }), file: () => okFile(REAL.join('\n')) });
    const box = await openDiff(view);
    expect(box.textContent).toContain('was not loaded');
    expect(box.textContent).not.toContain('do not touch the anchors');
  });

  it('does not draw lines past the loaded changes as unchanged', async () => {
    const view = mount(read('@ src/big.ts#target'), { diff: () => okDiff(FIRST_HUNK, { truncated: true }), file: () => okFile(REAL.join('\n')) });
    const drawer = await openDrawer(view);
    expect(drawer.querySelector('.lt-ledger-line.is-context')).toBeNull();
    expect(drawer.textContent).toContain('beyond the part of this file that was loaded');
  });
});

describe('a file gutted to a small one whose diff was cut while every loaded row is a removal', () => {
  it('does not take the file for a removed one, nor say the symbol is absent', async () => {
    const rows = Array.from({ length: 30 }, (_, at) => `-const old${at} = ${at};`);
    const view = mount(read('@ src/gutted.ts#target'), { diff: () => okDiff(['@@ -1,30 +1,2 @@', ...rows].join('\n'), { truncated: true }), file: () => okFile('export function target() {\n}') });
    const drawer = await openDrawer(view);
    expect(drawer.textContent).not.toContain('is not in this file');
    expect(drawer.textContent).toContain('beyond the part of this file that was loaded');
  });
});

describe('a clipped file whose hunk holds the symbol past the loaded text', () => {
  it('does not draw the old version of the function as if it were the whole answer', async () => {
    const head = Array.from({ length: 30 }, (_, at) => `const line${at + 1} = ${at + 1};`).join('\n');
    const hunk = lines('@@ -2999,3 +2999,4 @@', ' export function target() {', '-  return 50;', '+  return 51;', '+  // new', ' }');
    const view = mount(read('@ src/huge.ts#target'), { diff: () => okDiff(hunk, { partial: true }), file: () => okFile(head, { truncated: true }) });
    const drawer = await openDrawer(view);
    expect(drawer.textContent).toContain('beyond the part of this file that was loaded');
    expect(drawer.querySelector('.lt-ledger-line.is-removed')).toBeNull();
  });
});
