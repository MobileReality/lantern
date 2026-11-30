import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import path from 'node:path';
import { closeOverview, openOverview, overview } from './support/overview';
import { closeGraphHarness, launchGraphHarness, loadGraphFixture } from './support/graph-harness';
import type { GraphHarness } from './support/graph-harness';

let harness: GraphHarness;

test.beforeAll(async () => {
  process.env.LANTERN_GRAPH_PERFORMANCE_VIEWPORT = '1440x900';
  harness = await launchGraphHarness('macro-lab');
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

const segment = (page: Page, view: string) => page.locator(`.lt-viewbar .lt-segs [data-view="${view}"]`);

async function shoot(page: Page, name: string) {
  const dir = process.env.LANTERN_TOOLBAR_SHOTS;
  if (!dir) return;
  await page.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished)));
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
  await page.locator('.lt-toolbar').screenshot({ path: path.join(dir, `${name}-toolbar.png`) });
}

test.beforeEach(async () => {
  await loadGraphFixture(harness, 'macro-lab', undefined, '', { sections: 'demo' });
});

test('the views are one control, the pull request tools sit with the pull request, and the panels sit on the right', async () => {
  const page = harness.page;
  await expect(page.locator('.lt-viewbar .lt-segs [data-view]')).toHaveCount(3);
  await expect(segment(page, 'files')).toHaveAttribute('aria-pressed', 'true');
  await expect(segment(page, 'flow')).toHaveClass(/lt-seg-pr/);
  await expect(page.locator('.lt-panels .lt-panel-toggle')).toHaveText(['Overview', 'States 1', 'RBAC 2']);
  const views = await page.locator('.lt-viewbar .lt-segs').boundingBox();
  const panels = await page.locator('.lt-panels').boundingBox();
  if (!views || !panels) throw new Error('the toolbar is not on screen');
  expect(panels.x).toBeGreaterThan(views.x + views.width);
  await shoot(page, 'files');

  await segment(page, 'macro').click();
  await expect(page.locator('.lt-prctx [data-prmark]')).toHaveAttribute('aria-pressed', 'true');
  await shoot(page, 'macro');
});

test('Overview opens from the Files view and keeps Files on', async () => {
  const page = harness.page;
  await expect(segment(page, 'files')).toHaveAttribute('aria-pressed', 'true');
  await openOverview(page);
  await expect(overview(page).locator('.lt-brand h1')).toBeVisible();
  await expect(overview(page).locator('.chips .chip').first()).toBeVisible();
  await expect(segment(page, 'files')).toHaveAttribute('aria-pressed', 'true');
  await shoot(page, 'files-overview');
  await closeOverview(page);
});

test('Overview opens from the Flow view of the pull request and keeps Flow on', async () => {
  const page = harness.page;
  await segment(page, 'flow').click();
  await expect(segment(page, 'flow')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.lt-flow')).toBeVisible();
  await shoot(page, 'flow');
  await openOverview(page);
  await expect(overview(page).locator('.lt-brand h1')).toBeVisible();
  await expect(segment(page, 'flow')).toHaveAttribute('aria-pressed', 'true');
  await closeOverview(page);
});
