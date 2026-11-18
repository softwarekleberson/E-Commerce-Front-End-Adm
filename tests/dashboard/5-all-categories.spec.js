const { test, expect } = require('@playwright/test');
const { openDashboardWithPeriod, applyCategoryAndValidate } = require('./dashboard-test-helpers');

test('loads dashboard data for all categories', async ({ page }) => {
  test.setTimeout(180_000);
  const categorySelect = await openDashboardWithPeriod(page, expect);
  await applyCategoryAndValidate(page, expect, categorySelect, 'all');

  const chartPaths = page.locator('#chart-series path');
  await expect(chartPaths.first()).toBeVisible();
  await expect.poll(async () => chartPaths.evaluateAll((paths) =>
    paths.some((chartPath) => /\bL\b/.test(chartPath.getAttribute('d') || ''))
  )).toBe(true);
});
