const { test, expect } = require('@playwright/test');
const { openDashboardWithPeriod } = require('./dashboard-test-helpers');

test('loads the dashboard data for the selected period', async ({ page }) => {
  test.setTimeout(180_000);
  const categorySelect = await openDashboardWithPeriod(page, expect);
  await expect(categorySelect).toBeVisible();
});
