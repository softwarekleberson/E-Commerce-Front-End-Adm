const { test, expect } = require('@playwright/test');

const API_URL = 'http://localhost:8080';

test.describe('Cart reservation timeout settings', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('token', 'admin-test-token'));
  });

  test('loads the configured duration and saves the administrator update', async ({ page }) => {
    await page.route(`${API_URL}/adm/cart-reservation-timeout`, async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ minutes: 30 }),
        });
        return;
      }

      expect(route.request().method()).toBe('PUT');
      expect(route.request().headers().authorization).toBe('Bearer admin-test-token');
      expect(route.request().postDataJSON()).toEqual({ minutes: 75 });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ minutes: 75 }),
      });
    });

    await page.goto('/delete-orders.html');
    const minutesInput = page.getByLabel('Maximum reservation time (minutes)');
    await expect(minutesInput).toHaveValue('30');
    await minutesInput.fill('75');

    const saveResponse = page.waitForResponse((response) =>
      response.url() === `${API_URL}/adm/cart-reservation-timeout` &&
      response.request().method() === 'PUT'
    );
    await page.getByRole('button', { name: 'Save' }).click();
    await saveResponse;

    await expect(page.getByRole('status')).toHaveText('Reservation time saved successfully.');
    await expect(minutesInput).toHaveValue('75');
  });

  test('shows an explicit message when loading the saved duration fails', async ({ page }) => {
    await page.route(`${API_URL}/adm/cart-reservation-timeout`, async (route) => {
      await route.fulfill({ status: 500, body: 'Internal Server Error' });
    });

    await page.goto('/delete-orders.html');

    await expect(page.getByRole('status')).toHaveText('Could not load the reservation time.');
  });
});
