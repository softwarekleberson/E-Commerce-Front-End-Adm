const fs = require('node:fs');
const path = require('node:path');

function readEnvFile() {
  const envPath = path.resolve(__dirname, '../../.env');
  const entries = fs.readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.trim().startsWith('#'))
    .map((line) => {
      const separator = line.indexOf('=');
      return separator < 0
        ? null
        : [line.slice(0, separator).trim(), line.slice(separator + 1).trim().replace(/^(['"])(.*)\1$/, '$2')];
    })
    .filter(Boolean);

  return Object.fromEntries(entries);
}

async function loginAsAdmin(page, expect) {
  const env = readEnvFile();
  expect(env.ADMIN_EMAIL, 'ADMIN_EMAIL must be set in .env').toBeTruthy();
  expect(env.ADMIN_PASSWORD, 'ADMIN_PASSWORD must be set in .env').toBeTruthy();

  await page.goto('/login.html');
  await page.getByLabel('Email').fill(env.ADMIN_EMAIL);
  await page.getByLabel('Password').fill(env.ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL(/\/index\.html$/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('token'))).toBeTruthy();
}

function waitForDashboardResponse(page) {
  return page.waitForResponse((response) =>
    response.request().method() === 'GET'
    && response.url().startsWith('http://localhost:8080/adm/dashboard/sales?')
  );
}

async function openDashboardWithPeriod(page, expect) {
  await loginAsAdmin(page, expect);

  const initialResponsePromise = waitForDashboardResponse(page);
  await page.goto('/dashboard.html');
  const initialResponse = await initialResponsePromise;
  expect(
    initialResponse.ok(),
    `Dashboard data request failed (${initialResponse.status()}): ${initialResponse.url()}`
  ).toBeTruthy();

  const categorySelect = page.locator('#category');
  await expect.poll(() => categorySelect.locator('option').count()).toBeGreaterThan(1);

  await page.getByLabel('Start date').fill('2025-11-25');
  await page.getByLabel('End date').fill('2026-11-26');
  await page.waitForTimeout(3000);

  return categorySelect;
}

async function applyCategoryAndValidate(page, expect, categorySelect, category) {
  let selectedCategory = category;
  if (category !== 'all') {
    const availableValues = await categorySelect.locator('option').evaluateAll((options) =>
      options.map((option) => option.value).filter((value) => value !== 'all')
    );
    selectedCategory = availableValues.find((value) =>
      category.aliases.includes(value.toLowerCase())
    );
    expect(selectedCategory, `Category "${category.name}" was not loaded in the dashboard`).toBeTruthy();
  }

  await categorySelect.selectOption(selectedCategory);
  const responsePromise = waitForDashboardResponse(page);
  await page.getByRole('button', { name: 'Apply filters' }).click();
  const response = await responsePromise;

  expect(
    response.ok(),
    `Dashboard request for category "${typeof category === 'string' ? category : category.name}" failed (${response.status()}): ${response.url()}`
  ).toBeTruthy();

  const requestUrl = new URL(response.url());
  expect(requestUrl.searchParams.get('startDate')).toBe('2025-11-25');
  expect(requestUrl.searchParams.get('endDate')).toBe('2026-11-26');
  if (category === 'all') {
    expect(requestUrl.searchParams.has('category')).toBe(false);
  } else {
    expect(requestUrl.searchParams.get('category')).toBe(selectedCategory);
  }
  await page.waitForTimeout(3000);
}

module.exports = {
  openDashboardWithPeriod,
  applyCategoryAndValidate,
};
