const { test, expect } = require('@playwright/test');
const { openDashboardWithPeriod, applyCategoryAndValidate } = require('./dashboard-test-helpers');

test('filters dashboard data by Bolsas', async ({ page }) => {
  test.setTimeout(180_000);
  const categorySelect = await openDashboardWithPeriod(page, expect);
  await applyCategoryAndValidate(page, expect, categorySelect, {
    name: 'Bolsas',
    aliases: ['bolsas', 'bolsa', 'bags', 'bag']
  });
});
