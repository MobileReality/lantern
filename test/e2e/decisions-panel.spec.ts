import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LanternAdr, LanternMap, PrimitivesSection } from '../../src/main/lantern';
import { ADR_STATUS, PRIMITIVES_SECTION } from '../../src/shared/lantern-kinds';
import { closeGraphHarness, launchGraphHarness, loadGraphFixture } from './support/graph-harness';
import type { GraphHarness } from './support/graph-harness';
import { writeRealMap } from './support/real-map';

const SHOTS = process.env.LANTERN_DECISIONS_SHOTS;
const LABEL = process.env.LANTERN_DECISIONS_SHOTS_LABEL ?? 'after';
const PRIMITIVE_ID = 'dates';
const ADR_SLUG = 'primitives-live-in-the-map';

let harness: GraphHarness;
let scratch: string;
let map: LanternMap;

const primitivesOf = (data: LanternMap) => data.sections.filter((s): s is PrimitivesSection => s.type === PRIMITIVES_SECTION).flatMap((s) => s.primitives);

test.beforeAll(async () => {
  process.env.LANTERN_GRAPH_PERFORMANCE_VIEWPORT = '1440x900';
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'lantern-decisions-e2e-'));
  const real = await writeRealMap(process.cwd(), scratch);
  map = real.map;
  process.env.LANTERN_GRAPH_MAP = real.path;
  harness = await launchGraphHarness('real');
});

test.afterAll(async () => {
  delete process.env.LANTERN_GRAPH_PERFORMANCE_VIEWPORT;
  delete process.env.LANTERN_GRAPH_MAP;
  const errors = harness.errors;
  try {
    await closeGraphHarness(harness);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
    expect(errors).toEqual([]);
  }
});

const panel = (page: Page): Locator => page.locator('.lt-overlay');
const entry = (page: Page, key: string): Locator => page.locator(`[data-dec-key="${key}"]`);
const primitive = (page: Page) => entry(page, `prim:primitives:${PRIMITIVE_ID}`);
const decision = (page: Page) => entry(page, `adr:${ADR_SLUG}`);

async function shoot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
  fs.mkdirSync(SHOTS, { recursive: true });
  await panel(page).screenshot({ path: path.join(SHOTS, `${LABEL}-${name}.png`) });
}

test.beforeEach(async () => {
  await loadGraphFixture(harness, 'real', undefined, '', { styles: 'sections' });
  await harness.page.locator('.lt-sec[data-section="decisions"]').click();
  await expect(panel(harness.page)).toBeVisible();
  await expect.poll(() => panel(harness.page).evaluate((el) => getComputedStyle(el).position)).toBe('absolute');
});

test('the panel with this repo\'s real map, collapsed and with a primitive and the decision open', async () => {
  const page = harness.page;
  await expect(page.locator('[data-dec-key]:not([hidden])')).toHaveCount(primitivesOf(map).length + map.adrs.length);
  await shoot(page, 'collapsed');

  await primitive(page).locator('summary').click();
  await expect(primitive(page).locator('details')).toHaveAttribute('open', '');
  await shoot(page, 'primitive');

  await decision(page).locator('summary').click();
  await expect(decision(page).locator('details')).toHaveAttribute('open', '');
  await decision(page).scrollIntoViewIfNeeded();
  await shoot(page, 'decision');
});

test('decisions sit in their own group with a count, apart from the primitives', async () => {
  const page = harness.page;
  const primitives = primitivesOf(map).length;
  const group = (kind: string) => page.locator(`.dx-group[data-dec-group="${kind}"]`);
  await expect(group('adr')).toBeVisible();
  await expect(group('adr').locator('.dx-group-count')).toHaveText(String(map.adrs.length));
  await expect(group('adr').locator('[data-dec-key]')).toHaveCount(map.adrs.length);
  await expect(group('prim')).toBeVisible();
  await expect(group('prim').locator('.dx-group-count')).toHaveText(String(primitives));
  await expect(group('prim').locator('[data-dec-key]')).toHaveCount(primitives);
  await expect(page.locator('.dx-kinds')).toContainText(`Primitives ${primitives}`);
  await expect(page.locator('.dx-kinds')).toContainText(`Decisions ${map.adrs.length}`);
  await expect(primitive(page).locator('.sx-badge')).toHaveCount(0);

  await page.locator('.dx-kinds input[value="adr"]').check();
  await expect(page.locator('[data-dec-key]:not([hidden])')).toHaveCount(map.adrs.length);
  await expect(group('prim')).toBeHidden();
});

test('an accepted decision shows its status, and each row stays one line', async () => {
  const page = harness.page;
  const adr = map.adrs.find((a: LanternAdr) => a.slug === ADR_SLUG);
  expect(adr?.status).toBe(ADR_STATUS.accepted);
  await expect(decision(page).locator('.dx-status')).toHaveText(ADR_STATUS.accepted);
  await expect(decision(page).locator('.dx-status')).toHaveAttribute('data-status', ADR_STATUS.accepted);
  const rows = page.locator('[data-dec-key] summary');
  const heights = await rows.evaluateAll((all) => all.map((row) => row.getBoundingClientRect().height));
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(4);
});

test('opening a primitive shows its full text and the files it covers, and a file selects in the graph', async () => {
  const page = harness.page;
  const source = primitivesOf(map).find((p) => p.id === PRIMITIVE_ID);
  if (!source) throw new Error(`the map has no primitive ${PRIMITIVE_ID}`);
  await primitive(page).locator('summary').click();
  const detail = primitive(page).locator('.dx-detail');
  await expect(detail).toContainText(source.text);
  await expect(detail.locator('.dx-covers')).toBeVisible();
  const linked = source.cites.find((c) => c.mapped);
  if (!linked) throw new Error(`${PRIMITIVE_ID} cites no mapped file`);
  await expect(detail.locator(`[data-cite="${linked.path}"]`)).toBeVisible();
  await detail.locator(`[data-cite="${linked.path}"]`).click();
  await expect(panel(page)).toBeHidden();
});

test('opening a decision shows what it does, why, what it does not do and when to revisit', async () => {
  const page = harness.page;
  const adr = map.adrs.find((a: LanternAdr) => a.slug === ADR_SLUG);
  if (!adr) throw new Error(`the map has no decision ${ADR_SLUG}`);
  await decision(page).locator('summary').click();
  const detail = decision(page).locator('.dx-detail');
  for (const [label, text] of [['Doing', adr.doing], ['Why', adr.why], ['Not doing', adr.notDoing], ['Revisit when', adr.revisit]]) {
    await expect(detail.locator('.dx-field').filter({ has: page.locator('.dx-label', { hasText: new RegExp(`^${label}$`) }) })).toContainText(text);
  }
  await expect(detail.locator('.dx-covers')).toBeVisible();
});

test('a search that matches nothing says so, and clearing it brings the entries back', async () => {
  const page = harness.page;
  const search = page.locator('[data-dec-filter]');
  await search.fill('zzzz-no-such-thing');
  await expect(page.locator('[data-dec-key]:not([hidden])')).toHaveCount(0);
  await expect(page.locator('.dx-empty')).toBeVisible();
  await expect(page.locator('.dx-empty')).toContainText('zzzz-no-such-thing');
  await search.fill('');
  await expect(page.locator('.dx-empty')).toBeHidden();
  await expect(page.locator('[data-dec-key]:not([hidden])')).toHaveCount(primitivesOf(map).length + map.adrs.length);
});
