import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LanternAdr, LanternMap, PrimitiveEntry, PrimitivesSection } from '../../src/main/lantern';
import { ADR_KIND, ADR_STATUS, PRIMITIVE_IMPORTANCE, PRIMITIVE_KIND, PRIMITIVES_SECTION } from '../../src/shared/lantern-kinds';
import { closeGraphHarness, launchGraphHarness, loadGraphFixture } from './support/graph-harness';
import type { GraphHarness } from './support/graph-harness';
import { writeRealMap } from './support/real-map';

const SHOTS = process.env.LANTERN_DECISIONS_SHOTS;
const LABEL = process.env.LANTERN_DECISIONS_SHOTS_LABEL ?? 'after';
const WIDE = { width: 1440, height: 900 };
const NARROW_WINDOW = 480;
const PANEL_480_WINDOW = 800;
const MIN_CONTRAST = 4.5;

interface Located {
  key: string;
  section: PrimitivesSection;
  entry: PrimitiveEntry;
}

let harness: GraphHarness;
let scratch: string;
let map: LanternMap;

const sectionsOf = (data: LanternMap) => data.sections.filter((s): s is PrimitivesSection => s.type === PRIMITIVES_SECTION);
const locatedOf = (data: LanternMap): Located[] =>
  sectionsOf(data).flatMap((section) => section.primitives.map((entry) => ({ key: `${PRIMITIVE_KIND.prim}:${section.id}:${entry.id}`, section, entry })));
const keysOf = (all: Located[]) => all.map((l) => l.key);
const withImportance = (all: Located[], importance: string) => all.filter((l) => l.entry.importance === importance);

const declaredGroups = (data: LanternMap) => {
  const merged = new Map<string, string>();
  for (const section of sectionsOf(data)) for (const group of section.groups) if (!merged.has(group.id)) merged.set(group.id, group.label);
  return merged;
};

test.beforeAll(async () => {
  process.env.LANTERN_GRAPH_PERFORMANCE_VIEWPORT = `${WIDE.width}x${WIDE.height}`;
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
const shownKeys = (page: Page) => page.locator('[data-dec-key]:not([hidden])').evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.decKey ?? ''));
const allKeys = (page: Page) => page.locator('[data-dec-key]').evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.decKey ?? ''));
const keysIn = (page: Page, group: string) => page.locator(`.dx-group[data-dec-group="${group}"] [data-dec-key]`).evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.decKey ?? ''));

async function resizeWindow(width: number, height: number) {
  await harness.app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(size.width, size.height), { width, height });
  await expect.poll(() => harness.page.evaluate(() => window.innerWidth)).toBe(width);
}

async function shoot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
  fs.mkdirSync(SHOTS, { recursive: true });
  await panel(page).screenshot({ path: path.join(SHOTS, `${LABEL}-${name}.png`) });
}

async function scrollTo(page: Page, key: string) {
  await entry(page, key).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

function contrast(foreground: string, background: string) {
  const channels = (css: string) => (css.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  const luminance = (css: string) => {
    const [r, g, b] = channels(css).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

test.beforeEach(async () => {
  await resizeWindow(WIDE.width, WIDE.height);
  await loadGraphFixture(harness, 'real', undefined, '', { styles: 'sections' });
  await harness.page.locator('.lt-sec[data-section="decisions"]').click();
  await expect(panel(harness.page)).toBeVisible();
  await expect.poll(() => panel(harness.page).evaluate((el) => getComputedStyle(el).position)).toBe('absolute');
});

test('this repo\'s real map declares what the checks below rely on', () => {
  const all = locatedOf(map);
  expect(withImportance(all, PRIMITIVE_IMPORTANCE.core).length).toBeGreaterThan(0);
  expect(withImportance(all, PRIMITIVE_IMPORTANCE.niche).length).toBeGreaterThan(0);
  expect(declaredGroups(map).size).toBeGreaterThan(1);
});

test('the decisions band comes first, the core band right after it, and each group lists its niche entries last', async () => {
  const page = harness.page;
  const all = locatedOf(map);
  const core = keysOf(withImportance(all, PRIMITIVE_IMPORTANCE.core));
  const shown = await shownKeys(page);
  const adrKeys = map.adrs.map((a: LanternAdr) => `adr:${a.slug}`);
  expect(await keysIn(page, ADR_KIND)).toHaveLength(adrKeys.length);
  expect(shown.slice(adrKeys.length, adrKeys.length + core.length)).toEqual(core);
  expect(await keysIn(page, 'core')).toEqual(core);
  await expect(page.locator('.dx-group').nth(0)).toHaveAttribute('data-dec-group', ADR_KIND);
  await expect(page.locator('.dx-group').nth(1)).toHaveAttribute('data-dec-group', 'core');

  for (const [id] of declaredGroups(map)) {
    const members = all.filter((l) => l.entry.group === id && l.entry.importance !== PRIMITIVE_IMPORTANCE.core);
    if (!members.length) continue;
    const normal = keysOf(withImportance(members, PRIMITIVE_IMPORTANCE.normal));
    const niche = keysOf(withImportance(members, PRIMITIVE_IMPORTANCE.niche));
    expect(await keysIn(page, `g:${id}`), `group ${id}`).toEqual([...normal, ...niche]);
  }
  expect(withImportance(all, PRIMITIVE_IMPORTANCE.niche).some((l) => l.entry.group)).toBe(true);
});

test('each entry appears once, the groups follow the section\'s order with their counts, and a core entry is not repeated in its group', async () => {
  const page = harness.page;
  const all = locatedOf(map);
  const everyKey = await allKeys(page);
  expect(new Set(everyKey).size).toBe(everyKey.length);
  expect(everyKey).toHaveLength(all.length + map.adrs.length);

  const declared = [...declaredGroups(map)];
  const present = declared.filter(([id]) => all.some((l) => l.entry.group === id && l.entry.importance !== PRIMITIVE_IMPORTANCE.core));
  const headings = await page.locator('.dx-group[data-dec-group^="g:"] > .dx-group-head h3').allTextContents();
  expect(headings).toEqual(present.map(([, label]) => label));
  for (const [id] of present) {
    const expected = all.filter((l) => l.entry.group === id && l.entry.importance !== PRIMITIVE_IMPORTANCE.core).length;
    await expect(page.locator(`.dx-group[data-dec-group="g:${id}"] .dx-group-count`)).toHaveText(String(expected));
  }
  await expect(page.locator('.dx-group[data-dec-group="core"] .dx-group-count')).toHaveText(String(withImportance(all, PRIMITIVE_IMPORTANCE.core).length));
});

test('a core entry names its group quietly, and niche entries are quieter but still readable', async () => {
  const page = harness.page;
  const all = locatedOf(map);
  const core = withImportance(all, PRIMITIVE_IMPORTANCE.core).find((l) => l.entry.group);
  if (!core) throw new Error('the map has no core primitive in a group');
  const label = declaredGroups(map).get(core.entry.group ?? '');
  await expect(entry(page, core.key).locator('.dx-where')).toHaveText(label ?? '');

  const niche = withImportance(all, PRIMITIVE_IMPORTANCE.niche)[0];
  const normal = withImportance(all, PRIMITIVE_IMPORTANCE.normal)[0];
  await scrollTo(page, niche.key);
  const colorOf = (key: string) => entry(page, key).locator('.dx-line').evaluate((el) => {
    let at: HTMLElement | null = el as HTMLElement;
    let background = 'rgba(0, 0, 0, 0)';
    while (at && /rgba\(.*, 0\)$|transparent/.test(background)) {
      background = getComputedStyle(at).backgroundColor;
      at = at.parentElement;
    }
    return { color: getComputedStyle(el).color, background };
  });
  const quiet = await colorOf(niche.key);
  const plain = await colorOf(normal.key);
  expect(contrast(quiet.color, quiet.background)).toBeGreaterThanOrEqual(MIN_CONTRAST);
  expect(quiet.color).not.toBe(plain.color);
  const weight = (key: string) => entry(page, key).locator('.sx-id').evaluate((el) => Number(getComputedStyle(el).fontWeight));
  expect(await weight(withImportance(all, PRIMITIVE_IMPORTANCE.core)[0].key)).toBeGreaterThan(await weight(normal.key));
  expect(await weight(niche.key)).toBeLessThan(await weight(normal.key));
});

test('the importance filter shows only primitives of that level, disables what cannot combine, and the counts follow', async () => {
  const page = harness.page;
  const all = locatedOf(map);
  const core = keysOf(withImportance(all, PRIMITIVE_IMPORTANCE.core));
  const niche = keysOf(withImportance(all, PRIMITIVE_IMPORTANCE.niche));
  await expect(page.locator('.dx-importance')).toBeVisible();
  await expect(page.locator('[data-dec-importance-count="core"]')).toHaveText(String(core.length));
  await expect(page.locator('[data-dec-importance-count="niche"]')).toHaveText(String(niche.length));

  await page.locator('.dx-importance input[value="core"]').check();
  expect(await shownKeys(page)).toEqual(core);
  for (const kind of [ADR_KIND, PRIMITIVE_KIND.notprim]) {
    const chip = page.locator(`.dx-kinds input[value="${kind}"]`);
    if (await chip.count()) {
      await expect(chip).toBeDisabled();
      await expect(page.locator(`[data-dec-count="${kind}"]`)).toHaveText('0');
    }
  }
  await expect(page.locator('[data-dec-count="all"]')).toHaveText(String(core.length));
  await shoot(page, 'core-filter');

  await page.locator('.dx-importance input[value="niche"]').check();
  expect([...(await shownKeys(page))].sort()).toEqual([...niche].sort());
  await page.locator('.dx-importance input[value="any"]').check();
  await page.locator('.dx-kinds input[value="adr"]').check();
  expect([...(await shownKeys(page))].sort()).toEqual(map.adrs.map((a: LanternAdr) => `adr:${a.slug}`).sort());
  await expect(page.locator('.dx-importance input[value="core"]')).toBeDisabled();
});

test('a filter that hides the matches says so and clears, a search that matches nothing blames the search', async () => {
  const page = harness.page;
  const all = locatedOf(map);
  const core = withImportance(all, PRIMITIVE_IMPORTANCE.core)[0];
  const outside = all.find((l) => l.entry.importance !== PRIMITIVE_IMPORTANCE.core);
  if (!outside) throw new Error('the map has no primitive outside the core ones');
  const search = page.locator('[data-dec-filter]');

  await page.locator('.dx-importance input[value="core"]').check();
  await search.fill(outside.entry.id);
  await expect(page.locator('.dx-empty')).toBeVisible();
  await expect(page.locator('.dx-empty-title')).toContainText('Core');
  await expect(page.locator('.dx-empty-title')).not.toHaveText(/^Nothing matches/);
  await page.locator('.dx-empty [data-dec-clear="importance"]').click();
  await expect(page.locator('.dx-empty')).toBeHidden();
  expect(await shownKeys(page)).toContain(`prim:${outside.section.id}:${outside.entry.id}`);

  await search.fill('zzzz-no-such-thing');
  await expect(page.locator('.dx-empty-title')).toContainText('Nothing matches');
  await expect(page.locator('.dx-empty [data-dec-clear]')).toHaveCount(0);
  await search.fill('');
  await expect(entry(page, core.key)).toBeVisible();
});

test('a group heading stays in view while its rows scroll', async () => {
  const page = harness.page;
  const all = locatedOf(map);
  const longest = [...declaredGroups(map).keys()]
    .map((id) => ({ id, rows: all.filter((l) => l.entry.group === id && l.entry.importance !== PRIMITIVE_IMPORTANCE.core) }))
    .sort((a, b) => b.rows.length - a.rows.length)[0];
  expect(longest.rows.length).toBeGreaterThan(2);
  await page.locator('.sx-body').evaluate((body, id) => {
    const group = body.querySelector<HTMLElement>(`[data-dec-group="g:${id}"]`);
    if (group) body.scrollTop += group.getBoundingClientRect().top - body.getBoundingClientRect().top + 70;
  }, longest.id);
  const head = page.locator(`.dx-group[data-dec-group="g:${longest.id}"] > .dx-group-head`);
  const filter = page.locator('[data-dec-form]');
  await expect.poll(async () => {
    const [h, f] = await Promise.all([head.boundingBox(), filter.boundingBox()]);
    return h && f ? Math.abs(h.y - (f.y + f.height)) : Number.POSITIVE_INFINITY;
  }).toBeLessThan(3);
});

test('the panel with this repo\'s real map, at the top and with the niche entries of a group', async () => {
  const page = harness.page;
  const all = locatedOf(map);
  await expect(page.locator('[data-dec-key]:not([hidden])')).toHaveCount(all.length + map.adrs.length);
  await shoot(page, 'top');

  const niche = withImportance(all, PRIMITIVE_IMPORTANCE.niche).find((l) => l.entry.group);
  if (!niche) throw new Error('the map has no niche primitive in a group');
  await scrollTo(page, niche.key);
  await shoot(page, 'group-niche');

  const core = withImportance(all, PRIMITIVE_IMPORTANCE.core)[0];
  await page.locator('.sx-body').evaluate((el) => { el.scrollTop = 0; });
  await entry(page, core.key).locator('summary').click();
  await expect(entry(page, core.key).locator('details')).toHaveAttribute('open', '');
  await shoot(page, 'primitive-open');
});

test('at a narrow width nothing overlaps and every row stays on one line', async () => {
  const page = harness.page;
  for (const [window, panelWidth] of [[PANEL_480_WINDOW, 480], [NARROW_WINDOW, 420]]) {
    await resizeWindow(window, 700);
    await expect.poll(() => panel(page).evaluate((el) => Math.round(el.getBoundingClientRect().width))).toBe(panelWidth);
    const body = page.locator('.sx-body');
    expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    const rows = await page.locator('[data-dec-key] summary').evaluateAll((all) =>
      all.map((row) => {
        const box = row.getBoundingClientRect();
        const parts = [...row.children].map((child) => child.getBoundingClientRect());
        const overlap = parts.some((a, i) => parts.slice(i + 1).some((b) => a.width > 0 && b.width > 0 && a.left < b.right - 0.5 && b.left < a.right - 0.5));
        return { height: box.height, overflow: parts.some((p) => p.right > box.right + 0.5), overlap };
      }),
    );
    expect(rows.some((r) => r.overlap)).toBe(false);
    expect(rows.some((r) => r.overflow)).toBe(false);
    expect(Math.max(...rows.map((r) => r.height)) - Math.min(...rows.map((r) => r.height))).toBeLessThan(4);
    const chips = await page.locator('[data-dec-form] .dx-kind').evaluateAll((all) => all.map((c) => c.getBoundingClientRect().right));
    const form = await page.locator('[data-dec-form]').evaluate((el) => el.getBoundingClientRect().right);
    expect(Math.max(...chips)).toBeLessThanOrEqual(form + 0.5);
  }
});

test('the panel in a narrow window, at the top', async () => {
  const page = harness.page;
  await resizeWindow(PANEL_480_WINDOW, 700);
  await page.locator('.sx-body').evaluate((el) => { el.scrollTop = 0; });
  await shoot(page, 'narrow');
});

test('an accepted decision shows its status, and each row stays one line', async () => {
  const page = harness.page;
  const adr = map.adrs.find((a: LanternAdr) => a.status === ADR_STATUS.accepted);
  if (!adr) throw new Error('the map has no accepted decision');
  const status = entry(page, `adr:${adr.slug}`).locator('.dx-status');
  await expect(status).toHaveText(ADR_STATUS.accepted);
  await expect(status).toHaveAttribute('data-status', ADR_STATUS.accepted);
  const heights = await page.locator('[data-dec-key] summary').evaluateAll((all) => all.map((row) => row.getBoundingClientRect().height));
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(4);
});

test('decisions sit in their own group with a count, apart from the primitives, and the kind chips narrow the list', async () => {
  const page = harness.page;
  const primitives = locatedOf(map).length;
  const group = (kind: string) => page.locator(`.dx-group[data-dec-group="${kind}"]`);
  await expect(group(ADR_KIND)).toBeVisible();
  await expect(group(ADR_KIND).locator('.dx-group-count')).toHaveText(String(map.adrs.length));
  await expect(group(ADR_KIND).locator('[data-dec-key]')).toHaveCount(map.adrs.length);
  await expect(page.locator('.dx-kinds')).toContainText(`Primitives ${primitives}`);
  await expect(page.locator('.dx-kinds')).toContainText(`Decisions ${map.adrs.length}`);

  await page.locator(`.dx-kinds input[value="${ADR_KIND}"]`).check();
  await expect(page.locator('[data-dec-key]:not([hidden])')).toHaveCount(map.adrs.length);
  await expect(page.locator('.dx-group[data-dec-group="core"]')).toBeHidden();
});

test('opening a primitive shows its full text and the files it covers, and a file selects in the graph', async () => {
  const page = harness.page;
  const found = locatedOf(map).find((l) => l.entry.cites.some((c) => c.mapped));
  if (!found) throw new Error('the map has no primitive that cites a mapped file');
  await scrollTo(page, found.key);
  await entry(page, found.key).locator('summary').click();
  const detail = entry(page, found.key).locator('.dx-detail');
  await expect(detail).toContainText(found.entry.text);
  await expect(detail.locator('.dx-covers')).toBeVisible();
  const linked = found.entry.cites.find((c) => c.mapped);
  if (!linked) throw new Error(`${found.entry.id} cites no mapped file`);
  await expect(detail.locator(`[data-cite="${linked.path}"]`)).toBeVisible();
  await detail.locator(`[data-cite="${linked.path}"]`).click();
  await expect(panel(page)).toBeHidden();
});

test('opening a decision shows what it does, why, what it does not do and when to revisit', async () => {
  const page = harness.page;
  const adr = map.adrs[0];
  if (!adr) throw new Error('the map has no decision');
  await entry(page, `adr:${adr.slug}`).locator('summary').click();
  const detail = entry(page, `adr:${adr.slug}`).locator('.dx-detail');
  for (const [label, text] of [['Doing', adr.doing], ['Why', adr.why], ['Not doing', adr.notDoing], ['Revisit when', adr.revisit]]) {
    if (!text) continue;
    await expect(detail.locator('.dx-field').filter({ has: page.locator('.dx-label', { hasText: new RegExp(`^${label}$`) }) })).toContainText(text);
  }
  await expect(detail.locator('.dx-covers')).toBeVisible();
});

test('a search that matches nothing says so, and clearing it brings the entries back', async () => {
  const page = harness.page;
  const total = locatedOf(map).length + map.adrs.length;
  const search = page.locator('[data-dec-filter]');
  await search.fill('zzzz-no-such-thing');
  await expect(page.locator('[data-dec-key]:not([hidden])')).toHaveCount(0);
  await expect(page.locator('.dx-empty')).toBeVisible();
  await expect(page.locator('.dx-empty')).toContainText('zzzz-no-such-thing');
  await search.fill('');
  await expect(page.locator('.dx-empty')).toBeHidden();
  await expect(page.locator('[data-dec-key]:not([hidden])')).toHaveCount(total);
});
