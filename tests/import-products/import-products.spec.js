const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

function readEnvFile() {
  const envPath = path.resolve(__dirname, '../../.env');
  if (!fs.existsSync(envPath)) return {};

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

test('imports products and initial stock from produtos.xlsx', async ({ page }) => {
  test.skip(
    process.env.IMPORT_PRODUCTS_CONFIRM !== 'IMPORT',
    'This test creates records in the API. Set IMPORT_PRODUCTS_CONFIRM=IMPORT to run it.'
  );
  test.setTimeout(600_000);

  const env = readEnvFile();
  const email = process.env.ADMIN_EMAIL || env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD || env.ADMIN_PASSWORD;
  expect(email, 'Set ADMIN_EMAIL in the environment or .env').toBeTruthy();
  expect(password, 'Set ADMIN_PASSWORD in the environment or .env').toBeTruthy();

  const workbookPath = path.resolve(__dirname, '../../produtos.xlsx');
  expect(fs.existsSync(workbookPath), `Workbook not found: ${workbookPath}`).toBeTruthy();

  let productRequests = 0;
  let stockRequests = 0;
  const failedResponses = [];
  page.on('response', (response) => {
    const request = response.request();
    if (request.method() !== 'POST') return;

    if (response.url().endsWith('/adm/product')) productRequests++;
    if (response.url().endsWith('/adm/stock/input')) stockRequests++;
    if (!response.ok() && (response.url().endsWith('/adm/product') || response.url().endsWith('/adm/stock/input'))) {
      failedResponses.push(`${response.url()} returned HTTP ${response.status()}`);
    }
  });
  page.on('dialog', (dialog) => dialog.accept());
  await page.addInitScript(() => localStorage.setItem('token', 'playwright-import-test'));
  await page.goto('/import-products.html');

  await page.getByLabel('Product workbook').setInputFiles(workbookPath);
  const preview = page.locator('#preview');
  await expect(preview).toContainText(/products and initial stock entries are ready\./);
  const previewText = await preview.textContent();
  const productCount = Number(previewText.match(/^(\d+) products and initial stock entries are ready\./m)?.[1]);
  expect(productCount, 'The workbook must contain at least one product').toBeGreaterThan(0);

  await page.getByLabel('Administrator email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: /Validate workbook/ }).click();
  await expect(page.locator('#status')).toContainText('Review the preview');
  await page.getByRole('button', { name: /Import now/ }).click();

  const status = page.locator('#status');
  await expect(status).toHaveText(`Import complete: ${productCount} products and ${productCount} stock entries.`, {
    timeout: 600_000,
  });
  expect(failedResponses).toEqual([]);
  expect(productRequests).toBe(productCount);
  expect(stockRequests).toBe(productCount);
});
