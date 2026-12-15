import { expect, test } from '@playwright/test';
import type { GraphHarness } from './support/graph-harness';
import { closeGraphHarness, launchGraphHarness } from './support/graph-harness';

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

test('shows the primitive the pull request used and the decision it added, with details on hover and a copy per entry', async () => {
  const page = harness.page;
  const copied: string[] = [];
  await page.exposeFunction('recordCopy', (text: string) => void copied.push(text));
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => (window as unknown as { recordCopy(text: string): void }).recordCopy(text) } });
  });
  const row = page.locator('.lt-review .lt-decision-row');
  await expect(row).toBeVisible();
  await expect(row.locator('.lt-decision')).toHaveCount(2);

  const primitive = row.locator('[data-dec-id="calculateOrderTotal"]');
  await expect(primitive.locator('.lt-decision-verb')).toHaveText('used');
  await expect(primitive.locator('.lt-decision-line')).toHaveText('Use for any order total, never add prices by hand');
  const decision = row.locator('[data-dec-id="format-money-with-intl"]');
  await expect(decision.locator('.lt-decision-verb')).toHaveText('added');
  await expect(decision.locator('.lt-decision-line')).toHaveText('Format money with Intl.NumberFormat');

  await primitive.hover();
  await expect(page.locator('.lt-tip')).toContainText('Replaces: inline reduce over item prices');

  await decision.locator('.lt-decision-copy').click();
  await expect(decision.locator('.lt-decision-copy')).toHaveText('Copied');
  expect(copied).toHaveLength(1);
  expect(copied[0]).toMatch(/^\.lantern\/adr\/format-money-with-intl\.adr\nformat-money-with-intl\n\nFormat money with Intl\.NumberFormat\nStatus: accepted\nDoing: /);
});
