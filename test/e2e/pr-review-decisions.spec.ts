import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LanternMap, LanternPr } from '../../src/main/lantern';
import { closeGraphHarness, launchGraphHarness, loadGraphFixture } from './support/graph-harness';
import type { GraphHarness } from './support/graph-harness';
import { writeRealMap } from './support/real-map';

const SHOTS = process.env.LANTERN_PR_DECISIONS_SHOTS;
const LABEL = process.env.LANTERN_PR_DECISIONS_SHOTS_LABEL ?? 'after';
const WIDE = { width: 1440, height: 900 };
const NARROW_WINDOW = 480;
const FIRST_SHOWN = 5;
const HOUR_MS = 60 * 60 * 1000;
const MIN_LEFT_PANEL = 240;
const SEVERAL = '226';
const ONLY_ADR = '220';
const MANY = '212';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

let harness: GraphHarness;
let scratch: string;
let map: LanternMap;

const prOf = (id: string): LanternPr => map.prs.find((p) => p.id === id) as LanternPr;
const entriesOf = (id: string) => (prOf(id).primitives?.length ?? 0) + (prOf(id).adrs?.length ?? 0);

const side = (page: Page): Locator => page.locator('.lt-side:not(.lt-overview)');
const sideList = (page: Page): Locator => side(page).locator('.lt-decisions');
const ledgerList = (page: Page): Locator => page.locator('.lt-ledger .lt-decisions');
const shown = (list: Locator): Locator => list.locator('.lt-decision:visible');
const view = (page: Page, name: string): Locator => page.locator(`button[data-view="${name}"]`);

async function resizeWindow(width: number, height: number) {
  await harness.app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(size.width, size.height), { width, height });
  await expect.poll(() => harness.page.evaluate(() => window.innerWidth)).toBe(width);
}

async function openPr(id: string, shownView: 'files' | 'ledger', size = WIDE, extra: Record<string, string> = {}) {
  const page = harness.page;
  await resizeWindow(size.width, size.height);
  const pr = prOf(id);
  const now = new Date(Date.parse(pr.mergedAt || pr.opened) + HOUR_MS).toISOString();
  await loadGraphFixture(harness, 'real', id, '', { now, styles: 'sections', ...extra });
  await expect(page.locator(`.pr-head .pr-id`).first()).toContainText(`#${id}`);
  const wanted = view(page, shownView);
  if (shownView === 'ledger') await expect(wanted).toBeVisible();
  if ((await wanted.getAttribute('aria-pressed')) !== 'true') await wanted.click();
  await expect(wanted).toHaveAttribute('aria-pressed', 'true');
}

async function boxesOf(nodes: Locator): Promise<Box[]> {
  return nodes.evaluateAll((all) =>
    all.map((node) => {
      const r = node.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }),
  );
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;
const inside = (inner: Box, outer: Box) => inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5;

async function expectReadable(list: Locator) {
  const rows = await boxesOf(shown(list));
  expect(rows.length).toBeGreaterThan(0);
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) expect(overlaps(rows[i], rows[j]), `entries ${i} and ${j} overlap`).toBe(false);
  const [frame] = await boxesOf(list);
  for (const row of rows) expect(inside(row, frame), 'an entry leaves its list').toBe(true);
  const items = shown(list);
  for (let i = 0; i < rows.length; i++) {
    const parts = await boxesOf(items.nth(i).locator('.lt-decision-name, .lt-decision-detail, .lt-decision-copy'));
    for (const part of parts) expect(inside(part, rows[i]), `a part of entry ${i} leaves it`).toBe(true);
    for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) expect(overlaps(parts[a], parts[b]), `parts ${a} and ${b} of entry ${i} overlap`).toBe(false);
  }
  const clipped = await list.evaluate((node) => node.scrollWidth > node.clientWidth + 1);
  expect(clipped, 'the list scrolls sideways').toBe(false);
  await expectContrast(list);
}

async function expectContrast(list: Locator) {
  const low = await list.evaluate((root) => {
    const parse = (value: string) => {
      const m = value.match(/(?:rgba?|color)\(\s*(?:srgb\s+)?([^)]+)\)/);
      if (!m) return null;
      const nums = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      const scale = value.startsWith('color(') ? 255 : 1;
      return { r: nums[0] * scale, g: nums[1] * scale, b: nums[2] * scale, a: nums[3] ?? 1 };
    };
    const over = (top: { r: number; g: number; b: number; a: number }, under: { r: number; g: number; b: number }) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a) });
    const background = (node: Element) => {
      const layers: { r: number; g: number; b: number; a: number }[] = [];
      for (let at: Element | null = node; at; at = at.parentElement) {
        const c = parse(getComputedStyle(at).backgroundColor);
        if (c && c.a > 0) layers.push(c);
        if (c && c.a === 1) break;
      }
      return layers.reduceRight<{ r: number; g: number; b: number }>((under, layer) => over(layer, under), { r: 4, g: 13, b: 35 });
    };
    const lum = (c: { r: number; g: number; b: number }) => {
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const failures: string[] = [];
    for (const node of root.querySelectorAll('.lt-decisions-title, .lt-decisions-count, .lt-decision-name, .lt-decision-verb, .lt-decision-level, .lt-decision-note, .lt-decisions-more')) {
      if (!(node as HTMLElement).offsetParent) continue;
      const fore = parse(getComputedStyle(node).color);
      if (!fore) continue;
      const back = background(node);
      const text = over(fore, back);
      const [hi, lo] = [lum(text), lum(back)].sort((a, b) => b - a);
      const ratio = (hi + 0.05) / (lo + 0.05);
      if (ratio < 4.5) failures.push(`${node.className} ${ratio.toFixed(2)}`);
    }
    return failures;
  });
  expect(low, 'text below AA contrast').toEqual([]);
}

async function expectClearOfHeading(panel: Locator, key: string) {
  const [entry, heading] = await Promise.all([boxesOf(panel.locator(`[data-dec-key="${key}"] .dx-entry`)), boxesOf(panel.locator(`.dx-group:has([data-dec-key="${key}"]) .dx-group-head`))]);
  expect(entry[0].y, 'the entry starts under the sticky heading').toBeGreaterThanOrEqual(heading[0].y + heading[0].height + 2);
}

async function shoot(page: Page, name: string, target?: Locator) {
  if (!SHOTS) return;
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
  fs.mkdirSync(SHOTS, { recursive: true });
  const file = path.join(SHOTS, `${LABEL}-${name}.png`);
  if (target) await target.screenshot({ path: file });
  else await page.screenshot({ path: file });
}

async function narrowestLeftPanel(page: Page) {
  const split = page.locator('.lt-split').first();
  await split.focus();
  await page.keyboard.press('Home');
  await expect.poll(async () => (await boxesOf(side(page)))[0].width).toBeLessThanOrEqual(MIN_LEFT_PANEL + 1);
}

test.describe('demo pull request', () => {
  test.beforeAll(async () => {
    process.env.LANTERN_GRAPH_PERFORMANCE_VIEWPORT = `${WIDE.width}x${WIDE.height}`;
    harness = await launchGraphHarness('pr-review');
  });

  test.afterAll(async () => {
    delete process.env.LANTERN_GRAPH_PERFORMANCE_VIEWPORT;
    const errors = harness.errors;
    try {
      await closeGraphHarness(harness);
    } finally {
      expect(errors).toEqual([]);
    }
  });

  test('lists the primitive it used and the decision it added, with the whole text on hover and a copy per entry', async () => {
    const page = harness.page;
    const copied: string[] = [];
    await page.exposeFunction('recordCopy', (text: string) => void copied.push(text));
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => (window as unknown as { recordCopy(text: string): void }).recordCopy(text) } });
    });
    const list = sideList(page);
    await expect(list).toBeVisible();
    await expect(shown(list)).toHaveCount(2);
    await expect(shown(list).first()).toHaveAttribute('data-dec-id', 'format-money-with-intl');

    const decision = list.locator('[data-dec-id="format-money-with-intl"]');
    await expect(decision.locator('.lt-decision-verb')).toHaveText('added');
    await expect(decision).toHaveAttribute('data-dec-change', 'true');
    const primitive = list.locator('[data-dec-id="calculateOrderTotal"]');
    await expect(primitive.locator('.lt-decision-verb')).toHaveText('used');
    await expect(primitive).toHaveAttribute('data-dec-change', 'false');
    await expect(primitive.locator('.lt-decision-name')).toHaveText('calculateOrderTotal');
    await expectReadable(list);

    await primitive.locator('.lt-decision-open').hover();
    await expect(page.locator('.lt-tip')).toContainText('Replaces: inline reduce over item prices');

    await decision.locator('.lt-decision-copy').click();
    expect(copied).toHaveLength(1);
    expect(copied[0]).toMatch(/^\.lantern\/adr\/format-money-with-intl\.adr\nformat-money-with-intl\n\nFormat money with Intl\.NumberFormat\nStatus: accepted\nDoing: /);
  });
});

test.describe('real pull requests of this repository', () => {
  test.beforeAll(async () => {
    process.env.LANTERN_GRAPH_PERFORMANCE_VIEWPORT = `${WIDE.width}x${WIDE.height}`;
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-pr-decisions-e2e-'));
    const real = await writeRealMap(process.cwd(), scratch);
    map = real.map;
    process.env.LANTERN_GRAPH_MAP = real.path;
    process.env.LANTERN_GRAPH_FACTS = real.factsPath;
    harness = await launchGraphHarness('real');
  });

  test.afterAll(async () => {
    delete process.env.LANTERN_GRAPH_PERFORMANCE_VIEWPORT;
    delete process.env.LANTERN_GRAPH_MAP;
    delete process.env.LANTERN_GRAPH_FACTS;
    const errors = harness.errors;
    try {
      await closeGraphHarness(harness);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
      expect(errors).toEqual([]);
    }
  });

  test.describe('in the left panel, before any file is picked', () => {
    test('a pull request that used several primitives shows every entry under its title card, none overlapping', async () => {
      const page = harness.page;
      await openPr(SEVERAL, 'files');
      const list = sideList(page);
      await expect(list).toBeVisible();
      await expect(page.locator('.lt-review-head')).toBeHidden();
      await expect(shown(list)).toHaveCount(entriesOf(SEVERAL));
      expect(entriesOf(SEVERAL)).toBeGreaterThanOrEqual(4);
      await expect(list.locator('.lt-decisions-count')).toHaveText(String(entriesOf(SEVERAL)));
      const [head, title] = await Promise.all([boxesOf(page.locator('.pr-head').first()), boxesOf(list)]);
      expect(title[0].y).toBeGreaterThanOrEqual(head[0].y + head[0].height - 0.5);
      const steps = await boxesOf(page.locator('.lt-guide-pane, .pr-files').first());
      expect(steps[0].y).toBeGreaterThanOrEqual(title[0].y + title[0].height - 0.5);
      await expectReadable(list);
      await shoot(page, 'several-guide');
    });

    test('stays in the flow view, where the left panel is still beside it', async () => {
      const page = harness.page;
      await openPr(SEVERAL, 'files');
      await view(page, 'flow').click();
      await expect(view(page, 'flow')).toHaveAttribute('aria-pressed', 'true');
      const list = sideList(page);
      await expect(shown(list)).toHaveCount(entriesOf(SEVERAL));
      await expectReadable(list);
    });

    test('a pull request with only a decision shows it, where there is no file to pick', async () => {
      const page = harness.page;
      await openPr(ONLY_ADR, 'files');
      const list = sideList(page);
      await expect(shown(list)).toHaveCount(1);
      await expect(shown(list).first()).toHaveAttribute('data-dec-kind', 'adr');
      await expect(shown(list).first().locator('.lt-decision-verb')).toHaveText('added');
      await expect(view(page, 'ledger')).toHaveCount(0);
      await expectReadable(list);
      await shoot(page, 'adr-only-files');
    });

    test('a pull request with many entries shows the first few, and a toggle for the rest', async () => {
      const page = harness.page;
      await openPr(MANY, 'files');
      const list = sideList(page);
      const total = entriesOf(MANY);
      expect(total).toBeGreaterThan(FIRST_SHOWN);
      await expect(shown(list)).toHaveCount(FIRST_SHOWN);
      const more = list.locator('.lt-decisions-more');
      await expect(more).toHaveText(`Show all ${total}`);
      await expect(more).toHaveAttribute('aria-expanded', 'false');
      await expectReadable(list);
      await shoot(page, 'many-guide-collapsed');
      await more.click();
      await expect(shown(list)).toHaveCount(total);
      await expect(more).toHaveAttribute('aria-expanded', 'true');
      await expect(more).toHaveText('Show fewer');
      await expectReadable(list);
      await shoot(page, 'many-guide-all');
      await more.click();
      await expect(shown(list)).toHaveCount(FIRST_SHOWN);
    });

    test('keeps decisions first, then core, normal and niche primitives, and marks what the pull request changed', async () => {
      const page = harness.page;
      await openPr(MANY, 'files');
      const list = sideList(page);
      await list.locator('.lt-decisions-more').click();
      const rows = await shown(list).evaluateAll((all) => all.map((node) => ({ kind: (node as HTMLElement).dataset.decKind, level: (node as HTMLElement).dataset.decImportance ?? '' })));
      const firstPrimitive = rows.findIndex((r) => r.kind !== 'adr');
      expect(rows.slice(0, firstPrimitive).every((r) => r.kind === 'adr')).toBe(true);
      expect(rows.slice(firstPrimitive).every((r) => r.kind !== 'adr')).toBe(true);
      const rank = { core: 0, '': 1, niche: 2 } as const;
      const ranks = rows.slice(firstPrimitive).map((r) => rank[r.level as keyof typeof rank]);
      expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
      const changed = map.prs.find((p) => p.id === MANY)?.primitives?.filter((p) => p.use !== 'used').length ?? 0;
      await expect(list.locator('.lt-decision[data-dec-change="true"]')).toHaveCount(changed + (prOf(MANY).adrs?.length ?? 0));
      await expect(list.locator('.lt-decision[data-dec-change="true"]').first().locator('.lt-decision-verb')).toHaveText(/added|expanded|superseded/);
    });

    test('holds at the narrowest left panel', async () => {
      const page = harness.page;
      await openPr(MANY, 'files');
      await narrowestLeftPanel(page);
      const list = sideList(page);
      await expectReadable(list);
      await list.locator('.lt-decisions-more').click();
      await expectReadable(list);
      await shoot(page, 'narrow-panel', side(page));
      await openPr(SEVERAL, 'files');
      await narrowestLeftPanel(page);
      await expectReadable(sideList(page));
    });

    test('shows the whole description on hover and on keyboard focus, and copies what the panel copies', async () => {
      const page = harness.page;
      const copied: string[] = [];
      await openPr(SEVERAL, 'files');
      await page.exposeFunction('recordCopy', (text: string) => void copied.push(text));
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => (window as unknown as { recordCopy(text: string): void }).recordCopy(text) } });
      });
      const list = sideList(page);
      const first = shown(list).first();
      await first.locator('.lt-decision-open').hover();
      await expect(page.locator('.lt-tip')).toContainText('When to use');
      await page.mouse.move(0, 0);
      await expect(page.locator('.lt-tip')).toBeHidden();
      await list.locator('.lt-decision-open').first().focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(page.locator('.lt-tip')).toContainText('When to use');
      await first.locator('.lt-decision-copy').click();
      expect(copied).toHaveLength(1);
      expect(copied[0].split('\n')[0]).toMatch(/^\.lantern\//);
      await expect(first.locator('.lt-decision-copy')).toHaveAttribute('data-copied', 'true');
    });

    test('opens the entry in the Decisions panel, expanded and in view, and Escape goes back', async () => {
      const page = harness.page;
      await openPr(MANY, 'files');
      const list = sideList(page);
      await list.locator('.lt-decisions-more').click();
      const last = shown(list).last();
      const key = await last.getAttribute('data-dec-key');
      await last.locator('.lt-decision-open').click();
      const panel = page.locator('.lt-overlay');
      await expect(panel).toBeVisible();
      const entry = panel.locator(`[data-dec-key="${key}"]`);
      await expect(entry.locator('details.dx-fold')).toHaveAttribute('open', '');
      await expect(entry.locator('summary')).toBeInViewport({ ratio: 1 });
      await expectClearOfHeading(panel, key as string);
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(sideList(page)).toBeVisible();
    });
  });

  test.describe('in the ledger', () => {
    test('a pull request that used several primitives shows them in the ledger itself, at once, none overlapping', async () => {
      const page = harness.page;
      await openPr(SEVERAL, 'ledger');
      await expect(side(page)).toBeHidden();
      const list = ledgerList(page);
      await expect(list).toBeVisible();
      await expect(shown(list)).toHaveCount(entriesOf(SEVERAL));
      await expect(shown(list).first()).toBeInViewport();
      await expect(page.locator('.lt-ledger-summary')).toBeVisible();
      const [listBox, summary] = await Promise.all([boxesOf(list), boxesOf(page.locator('.lt-ledger-summary'))]);
      expect(listBox[0].y + listBox[0].height).toBeLessThanOrEqual(summary[0].y + 0.5);
      await expect(page.locator('.lt-decisions:visible')).toHaveCount(1);
      await expectReadable(list);
      const [title, heading, firstName, firstDetail] = await Promise.all([boxesOf(page.locator('.lt-ledger-title')), boxesOf(list.locator('.lt-decisions-head')), boxesOf(shown(list).first().locator('.lt-decision-name')), boxesOf(shown(list).first().locator('.lt-decision-detail'))]);
      expect(Math.abs(heading[0].x - title[0].x)).toBeLessThanOrEqual(1);
      expect(Math.abs(firstName[0].x - title[0].x)).toBeLessThanOrEqual(1);
      expect(firstDetail[0].x - (firstName[0].x + firstName[0].width)).toBeLessThanOrEqual(24);
      const rows = new Set((await boxesOf(shown(list))).map((row) => Math.round(row.y)));
      expect(rows.size, 'entries fill the width instead of stacking').toBeLessThanOrEqual(1);
      await shoot(page, 'several-ledger');
    });

    test('keeps the names of one row level when a decision sits beside primitives', async () => {
      const page = harness.page;
      await openPr(SEVERAL, 'ledger');
      const list = ledgerList(page);
      await list.locator('.lt-decision').first().evaluate((row) => {
        const adr = row.cloneNode(true) as HTMLElement;
        adr.dataset.decKind = 'adr';
        row.before(adr);
      });
      const names = (await boxesOf(shown(list).locator('.lt-decision-name'))).slice(0, 4);
      expect(names).toHaveLength(4);
      for (const name of names) expect(Math.abs(name.y - names[0].y)).toBeLessThanOrEqual(1);
    });

    test('a pull request with many entries shows the first few and a toggle', async () => {
      const page = harness.page;
      await openPr(MANY, 'ledger');
      const list = ledgerList(page);
      await expect(shown(list)).toHaveCount(FIRST_SHOWN);
      await expect(list.locator('.lt-decisions-more')).toHaveText(`Show all ${entriesOf(MANY)}`);
      await expectReadable(list);
      const manyRows = new Set((await boxesOf(shown(list))).map((row) => Math.round(row.y)));
      expect(manyRows.size).toBeLessThanOrEqual(2);
      await shoot(page, 'many-ledger');
      await list.locator('.lt-decisions-more').click();
      await expect(shown(list)).toHaveCount(entriesOf(MANY));
      await expectReadable(list);
      await shoot(page, 'many-ledger-all');
    });

    test('holds in a narrow window', async () => {
      const page = harness.page;
      await openPr(SEVERAL, 'ledger', { width: NARROW_WINDOW, height: WIDE.height });
      await expect(shown(ledgerList(page))).toHaveCount(entriesOf(SEVERAL));
      await expectReadable(ledgerList(page));
      await shoot(page, 'several-ledger-narrow');
      await openPr(MANY, 'ledger', { width: NARROW_WINDOW, height: WIDE.height });
      await ledgerList(page).locator('.lt-decisions-more').click();
      await expectReadable(ledgerList(page));
      await shoot(page, 'many-ledger-narrow');
    });

    test('opens an entry in the Decisions panel, and closing it returns to the same place in the ledger', async () => {
      const page = harness.page;
      await openPr(SEVERAL, 'ledger');
      const main = page.locator('.lt-main');
      const scrolled = await main.evaluate((node) => {
        node.scrollTop = 120;
        return node.scrollTop;
      });
      expect(scrolled).toBeGreaterThan(0);
      const target = shown(ledgerList(page)).first();
      const key = await target.getAttribute('data-dec-key');
      await target.locator('.lt-decision-open').evaluate((node) => (node as HTMLElement).click());
      const panel = page.locator('.lt-overlay');
      await expect(panel).toBeVisible();
      await expect(panel.locator(`[data-dec-key="${key}"] details.dx-fold`)).toHaveAttribute('open', '');
      await expect(panel.locator(`[data-dec-key="${key}"] summary`)).toBeInViewport({ ratio: 1 });
      await expectClearOfHeading(panel, key as string);
      await shoot(page, 'several-ledger-open');
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(side(page)).toBeHidden();
      expect(await main.evaluate((node) => node.scrollTop)).toBe(scrolled);
    });
  });

  test.describe('an added primitive the checked-out map does not have', () => {
    const added = () => prOf(SEVERAL).primitives?.[0].id as string;

    async function opensAndReturns(page: Page, list: Locator, shot: string) {
      const entry = list.locator(`[data-dec-id="${added()}"]`);
      await expect(entry).toHaveAttribute('data-unknown', 'false');
      await expect(entry.locator('.lt-decision-note')).toHaveCount(0);
      await expect(entry.locator('.lt-decision-copy')).toBeVisible();
      const open = entry.locator('.lt-decision-open');
      await open.focus();
      await page.keyboard.press('Enter');
      const panel = page.locator('.lt-overlay');
      const key = await entry.getAttribute('data-dec-key');
      const shownEntry = panel.locator(`[data-dec-key="${key}"]`);
      await expect(shownEntry.locator('details.dx-fold')).toHaveAttribute('open', '');
      await expect(shownEntry.locator('.dx-from')).toHaveText('From this pull request, not in the checked-out map yet.');
      await expect(shownEntry.locator('summary')).toBeInViewport({ ratio: 1 });
      await shoot(page, shot);
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(open).toBeFocused();
    }

    test('opens from the left panel and comes back', async () => {
      const page = harness.page;
      await openPr(SEVERAL, 'files', WIDE, { absent: added() });
      const list = sideList(page);
      const more = list.locator('.lt-decisions-more');
      if (await more.count()) await more.click();
      await opensAndReturns(page, list, 'added-from-panel');
    });

    test('opens from the ledger and comes back', async () => {
      const page = harness.page;
      await openPr(SEVERAL, 'ledger', WIDE, { absent: added() });
      const list = ledgerList(page);
      const more = list.locator('.lt-decisions-more');
      if (await more.count()) await more.click();
      await opensAndReturns(page, list, 'added-from-ledger');
    });
  });

  test('a pull request with no facts still shows its entries beside the file list', async () => {
    const page = harness.page;
    await openPr(ONLY_ADR, 'files');
    await expect(sideList(page)).toBeVisible();
    await expect(page.locator('.lt-ledger .lt-decisions')).toHaveCount(0);
  });
});
