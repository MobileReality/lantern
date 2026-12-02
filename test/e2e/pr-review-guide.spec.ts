import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { GraphHarness } from './support/graph-harness';
import { closeGraphHarness, launchGraphHarness, loadGraphFixture } from './support/graph-harness';

let harness: GraphHarness;

test.beforeAll(async () => {
  process.env.LANTERN_GRAPH_PERFORMANCE_VIEWPORT = '1440x900';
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

const step = (page: Page, index: number) => page.locator(`.lt-side .lt-guide-step[data-step="${index}"]`);
const file = (page: Page, index: number, path: string) => step(page, index).locator(`.lt-guide-file[data-path="${path}"] .lt-guide-file-name`);
const reviewed = (page: Page) => page.locator('.lt-review .lt-code-path');

async function openGuide() {
  await loadGraphFixture(harness, 'pr-review', undefined, '', { guide: 'demo' });
  await expect(harness.page.locator('.lt-side .lt-guide-pane')).toBeAttached();
}

test('has no Guide button, and puts the summary, the risk and the steps in the left pane in place of the file list', async () => {
  await openGuide();
  const page = harness.page;
  await expect(page.locator('.lt-viewbar [data-view="guide"]')).toHaveCount(0);
  await expect(page.locator('.lt-viewbar [data-view="files"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.lt-viewbar [data-view="flow"]')).toBeVisible();
  await expect(page.locator('.lt-guide')).toHaveCount(0);
  await expect(page.locator('.lt-side .pr-ordered .pr-file')).toHaveCount(0);
  await expect(page.locator('.lt-guide-summary')).toContainText('adds up itemized prices');
  await expect(page.locator('.lt-guide-risk')).toContainText('Medium risk');
  await expect(page.locator('.lt-side .lt-guide-step .lt-guide-title')).toHaveText(['Add the shared total helper', 'Move checkout onto it', 'Format the amount as currency', 'Show the total and the pay action', 'Cover the helper with a test']);
  await expect(step(page, 0)).toContainText('read its contract first');
  await expect(step(page, 0)).toHaveAttribute('data-open', 'true');
  await expect(step(page, 2)).toHaveAttribute('data-open', 'false');
  await expect(step(page, 2).locator('.lt-guide-why')).toBeHidden();
  await expect(step(page, 2).locator('.lt-guide-file')).toHaveCount(1);
  await expect(step(page, 1).locator('.lt-guide-file')).toHaveCount(2);
});

test('a file in the left pane opens its own diff in the middle, with the step title and why, and the lines the step names marked', async () => {
  await openGuide();
  const page = harness.page;
  await file(page, 3, 'src/checkout/order-summary.tsx').click();
  await expect(reviewed(page)).toHaveCount(1);
  await expect(reviewed(page)).toContainText('order-summary.tsx');
  await expect(page.locator('.lt-review .cl.add').first()).toBeVisible();
  await expect(page.locator('.lt-review .lt-guide-note-title')).toHaveText('Show the total and the pay action');
  await expect(page.locator('.lt-review .lt-guide-note-label')).toContainText('Step 4 of 5');
  await expect(page.locator('.lt-review .lt-guide-note-why')).toContainText('button that stays disabled');
  await expect(step(page, 3).locator('.lt-guide-file[data-current="true"]')).toHaveCount(1);
  await expect(step(page, 2).locator('.lt-guide-file[data-current="true"]')).toHaveCount(0);
  await expect(step(page, 3)).toHaveAttribute('aria-current', 'step');
  const marked = page.locator('.lt-review .cl.guide-hit');
  await expect(marked.first()).toBeVisible();
  await expect(page.locator('.lt-review .cl.guide-hit', { hasText: 'aria-live' })).toHaveCount(1);
  await file(page, 2, 'src/checkout/order-summary.tsx').click();
  await expect(page.locator('.lt-review .lt-guide-note-title')).toHaveText('Format the amount as currency');
  await expect(page.locator('.lt-review .cl.guide-hit', { hasText: 'Intl.NumberFormat' })).toHaveCount(1);
  await expect(page.locator('.lt-review .cl.guide-hit', { hasText: 'aria-live' })).toHaveCount(0);
  await expect(step(page, 2).locator('.lt-guide-file[data-current="true"]')).toHaveCount(1);
  await expect(step(page, 3).locator('.lt-guide-file[data-current="true"]')).toHaveCount(0);
});

test('the arrow keys walk the files in guide order across steps, and the middle diff follows', async () => {
  await openGuide();
  const page = harness.page;
  await file(page, 0, 'src/pricing/calculate-order-total.ts').click();
  await expect(reviewed(page)).toContainText('calculate-order-total.ts');
  await expect(page.locator('.lt-review .lt-step-count')).toHaveText('1 / 6');
  await page.keyboard.press('ArrowRight');
  await expect(reviewed(page)).toContainText('use-checkout.ts');
  await expect(page.locator('.lt-review .lt-guide-note-title')).toHaveText('Move checkout onto it');
  await page.keyboard.press('ArrowRight');
  await expect(reviewed(page)).toContainText('legacy-total.ts');
  await expect(page.locator('.lt-review .cl.del').first()).toContainText('legacyTotal');
  await page.keyboard.press('ArrowRight');
  await expect(reviewed(page)).toContainText('order-summary.tsx');
  await expect(page.locator('.lt-review .lt-guide-note-title')).toHaveText('Format the amount as currency');
  await page.keyboard.press('ArrowRight');
  await expect(reviewed(page)).toContainText('order-summary.tsx');
  await expect(page.locator('.lt-review .lt-guide-note-title')).toHaveText('Show the total and the pay action');
  await expect(step(page, 3).locator('.lt-guide-file[data-current="true"]')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect(reviewed(page)).toContainText('calculate-order-total.test.ts');
  await expect(step(page, 4).locator('.lt-guide-file[data-current="true"]')).toHaveCount(1);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.lt-review .lt-guide-note-title')).toHaveText('Show the total and the pay action');
});

test('the ticks stay while files change', async () => {
  await openGuide();
  const page = harness.page;
  await step(page, 0).locator('.lt-guide-check').check();
  await expect(step(page, 0)).toHaveAttribute('data-done', 'true');
  await file(page, 1, 'src/checkout/use-checkout.ts').click();
  await page.keyboard.press('ArrowRight');
  await expect(step(page, 0)).toHaveAttribute('data-done', 'true');
  await step(page, 2).locator('.lt-guide-fold').click();
  await expect(step(page, 2)).toHaveAttribute('data-open', 'true');
  await expect(step(page, 2).locator('.lt-guide-why')).toBeVisible();
});

test('Flow opens while the guide is shown, keeps the steps in the left pane and a file still opens in the middle', async () => {
  await openGuide();
  const page = harness.page;
  await file(page, 0, 'src/pricing/calculate-order-total.ts').click();
  await page.locator('.lt-viewbar [data-view="flow"]').click();
  await expect(page.locator('.lt-flow')).toBeVisible();
  await expect(page.locator('.lt-viewbar [data-view="flow"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.lt-side .lt-guide-pane')).toBeVisible();
  await expect(reviewed(page)).toContainText('calculate-order-total.ts');
  await file(page, 1, 'src/checkout/use-checkout.ts').click();
  await expect(reviewed(page)).toContainText('use-checkout.ts');
  await expect(page.locator('.lt-flow')).toBeVisible();
  await page.locator('.lt-viewbar [data-view="files"]').click();
  await expect(page.locator('.lt-flow')).toBeHidden();
  await expect(page.locator('.lt-side .lt-guide-pane')).toBeVisible();
  await expect(reviewed(page)).toContainText('use-checkout.ts');
});

test('the left pane of the guide hides and comes back with the saved layout like the file list', async () => {
  await loadGraphFixture(harness, 'pr-review');
  const page = harness.page;
  await page.keyboard.press('Alt+1');
  await expect(page.locator('.lt-side:not(.lt-overview)')).toBeHidden();
  await openGuide();
  await expect(page.locator('.lt-side:not(.lt-overview)')).toBeHidden();
  await page.keyboard.press('Alt+0');
  await expect(page.locator('.lt-side .lt-guide-pane')).toBeVisible();
  await expect(page.locator('.lt-side .lt-guide-step')).toHaveCount(5);
});

const head = (page: Page) => page.locator('.lt-side .pr-head');
const headToggle = (page: Page) => head(page).locator('.pr-head-toggle');

test('Macro keeps the guide in the left pane in place of the changed-files list', async () => {
  await loadGraphFixture(harness, 'areas-pr', undefined, '', { guide: 'demo', macro: 'areas' });
  const page = harness.page;
  const macro = page.locator('.lt-viewbar [data-view="macro"]');
  if ((await macro.getAttribute('aria-pressed')) !== 'true') await macro.click();
  await expect(macro).toHaveAttribute('aria-pressed', 'true');
  const side = page.locator('.lt-side:not(.lt-overview)');
  await expect(side.locator('.lt-guide-pane')).toBeVisible();
  await expect(side.locator('.lt-guide-step')).toHaveCount(3);
  await expect(side.locator('.pr-ordered .pr-file')).toHaveCount(0);
  await expect(side.locator('.pr-head')).toBeVisible();
  await expect(side.locator('.pr-head-toggle')).toHaveAttribute('aria-expanded', 'false');
  await side.locator('.lt-guide-step[data-step="1"] .lt-guide-file-name').click();
  await expect(page.locator('.lt-review .lt-guide-note-title')).toHaveText('Review area 2');
  await expect(side.locator('.lt-guide-step[data-step="1"] .lt-guide-file[data-current="true"]')).toHaveCount(1);
});

test('the overview card is a compact bar with a guide, opens on its toggle, and is the same in Flow', async () => {
  await openGuide();
  const page = harness.page;
  await expect(headToggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(head(page).locator('.pr-id')).toContainText('#');
  await expect(head(page).locator('.pr-badge')).toBeVisible();
  await expect(head(page).locator('.pr-title')).toBeVisible();
  await expect(head(page).locator('.pr-open-link')).toBeVisible();
  await expect(head(page).locator('.pr-head-more')).toBeHidden();
  await expect(head(page).locator('.pr-meta').first()).toBeHidden();
  await headToggle(page).click();
  await expect(headToggle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(head(page).locator('.pr-head-more')).toBeVisible();
  await expect(head(page).locator('.pr-meta').first()).toBeVisible();
  await page.locator('.lt-viewbar [data-view="flow"]').click();
  await expect(page.locator('.lt-flow')).toBeVisible();
  await expect(headToggle(page)).toHaveAttribute('aria-expanded', 'true');
  await headToggle(page).click();
  await expect(head(page).locator('.pr-head-more')).toBeHidden();
  await expect(page.locator('.lt-side .lt-guide-pane')).toBeVisible();
});

test('with a guide the middle pane shows the step note and no REASON block above the diff', async () => {
  await openGuide();
  const page = harness.page;
  await file(page, 3, 'src/checkout/order-summary.tsx').click();
  await expect(page.locator('.lt-review .lt-guide-note')).toBeVisible();
  await expect(page.locator('.lt-review .lt-modal-reason')).toHaveCount(0);
  await expect(page.locator('.lt-review .lt-reason-label')).toHaveCount(0);
});

test('a pull request with no guide keeps the file list and offers no guide', async () => {
  await loadGraphFixture(harness, 'pr-review');
  const page = harness.page;
  await expect(headToggle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(head(page).locator('.pr-head-more')).toBeVisible();
  await expect(page.locator('.lt-review .lt-modal-reason')).toHaveCount(1);
  await expect(page.locator('.lt-viewbar [data-view="guide"]')).toHaveCount(0);
  await expect(page.locator('.lt-guide-pane')).toHaveCount(0);
  await expect(page.locator('.pr-ordered .pr-file')).toHaveCount(5);
  await expect(page.locator('.lt-pixi-node-access.pr-new')).toContainText('calculate-order-total.ts');
});

const CRUCIAL_PATH = 'src/checkout/use-checkout.ts';
const crucialCard = (page: Page) => page.locator('.lt-review .lt-crucial');
const crucialParts = (page: Page) => crucialCard(page).locator('.lt-crucial-part');
const crucialLabels = (page: Page) => crucialParts(page).locator('.lt-crucial-file');
const crucialTip = (page: Page) => page.locator('#lt-tip');

async function openCrucialDiff() {
  await openGuide();
  const page = harness.page;
  await file(page, 1, CRUCIAL_PATH).click();
  await page.locator('.lt-review [data-review-mode="diff"]').click();
  await expect(reviewed(page)).toContainText('use-checkout.ts');
  await expect(crucialParts(page)).toHaveCount(2);
}

test('a crucial file shows its diagram above the diff with the parts, a user and the one sentence', async () => {
  await openCrucialDiff();
  const page = harness.page;
  await expect(crucialCard(page)).toBeVisible();
  await expect(crucialCard(page).locator('.lt-crucial-why')).toHaveText('The hook is where checkout takes its total and its currency from the shared pricing helper.');
  await expect(crucialCard(page).locator('.lt-crucial-core .lt-crucial-name')).toContainText('use-checkout.ts');
  await expect(crucialCard(page).locator('.lt-crucial-part .lt-crucial-chip')).toHaveText(['calculateOrderTotal', 'DEFAULT_CURRENCY']);
  await expect(crucialCard(page).locator('.lt-crucial-user')).toHaveCount(1);
  await expect(crucialCard(page).locator('.lt-crucial-user .lt-crucial-file')).toHaveText('checkout-page.tsx');
});

test('hovering a part shows its label and line, and moving away hides it', async () => {
  await openCrucialDiff();
  const page = harness.page;
  await expect(crucialTip(page)).toBeHidden();
  await crucialLabels(page).first().hover();
  await expect(crucialTip(page)).toBeVisible();
  await expect(crucialTip(page)).toContainText('calculateOrderTotal');
  await expect(crucialTip(page)).toContainText('adds up the item prices');
  await expect(crucialTip(page)).toContainText('line 4');
  await crucialCard(page).locator('.lt-crucial-why').hover();
  await expect(crucialTip(page)).toBeHidden();
});

test('clicking a part scrolls the diff to its call line and flashes it', async () => {
  await openCrucialDiff();
  const page = harness.page;
  const row = page.locator('.lt-review .cl:has(> .ln:nth-of-type(2):text-is("4"))');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('calculateOrderTotal([24, 18])');
  await expect(page.locator('.lt-review .cl.lt-crucial-flash')).toHaveCount(0);
  await crucialLabels(page).first().click();
  await expect(row).toHaveClass(/lt-crucial-flash/);
  await expect(page.locator('.lt-review .cl.lt-crucial-flash')).toHaveCount(1);
  await expect(row).toBeInViewport();
});

test('a file that is not crucial shows no diagram, and the guide list marks only the crucial one', async () => {
  await openCrucialDiff();
  const page = harness.page;
  const crucialFile = step(page, 1).locator(`.lt-guide-file[data-path="${CRUCIAL_PATH}"]`);
  await expect(crucialFile).toHaveAttribute('data-crucial', 'true');
  await expect(crucialFile.locator('.lt-guide-crucial')).toHaveCount(1);
  await expect(page.locator('.lt-side .lt-guide-file[data-crucial="true"]')).toHaveCount(1);
  await file(page, 3, 'src/checkout/order-summary.tsx').click();
  await expect(reviewed(page)).toContainText('order-summary.tsx');
  await expect(page.locator('.lt-review .lt-crucial')).toHaveCount(0);
  await expect(step(page, 3).locator('.lt-guide-crucial')).toHaveCount(0);
});
