import { expect, test } from '@playwright/test';

test.describe('markets and infrastructure', () => {
  test('market workspace: banner, watchlist persistence, chart modes, comparison and simulated portfolio', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/markets');
    await expect(page.getByRole('heading', { name: 'Market Intelligence', level: 1 })).toBeVisible();
    await expect(page.getByText('SIMULATED MARKET DATA — NOT A LIVE EXCHANGE FEED.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'NOVA price action' })).toBeVisible();
    await expect(page.locator('.market-chart canvas').first()).toBeVisible({ timeout: 10_000 });

    // Watchlist add persists across reload.
    await page.getByRole('button', { name: 'Add HELX to watchlist' }).click();
    await expect(page.getByRole('button', { name: 'Remove HELX from watchlist' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Remove HELX from watchlist' })).toBeVisible();
    await expect(page.locator('.watch-toolbar')).toContainText('Watchlist · 5');

    // Switch chart style and symbol (URL param drives selection).
    await page.getByRole('button', { name: 'Line', exact: true }).click();
    await page.locator('.watch-main').filter({ hasText: 'AXIS' }).first().click();
    await expect(page).toHaveURL(/symbol=AXIS/);
    await expect(page.getByRole('heading', { name: 'AXIS price action' })).toBeVisible();
    await expect(page.locator('.market-chart canvas').first()).toBeVisible();

    // Compare AXIS with NOVA.
    await page.getByLabel(/Add to comparison/).check();
    await page.locator('.watch-main').filter({ hasText: 'NOVA' }).first().click();
    await page.getByLabel(/Add to comparison/).check();
    await expect(page.getByRole('heading', { name: 'Instrument comparison' })).toBeVisible();
    expect(await page.locator('.market-main canvas').count()).toBeGreaterThanOrEqual(2);

    // Simulated portfolio: add a new holding and verify it appears in the allocation table.
    await page.getByRole('button', { name: 'Manage portfolio' }).click();
    const dialog = page.getByRole('dialog', { name: 'Simulated portfolio positions' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Instrument').selectOption('VECT');
    await dialog.getByLabel('Quantity').fill('12');
    await dialog.getByLabel('Average purchase price (USD)').fill('40');
    await dialog.locator('.dialog-foot').getByRole('button', { name: 'Save position' }).click();
    await expect(dialog.locator('.position-row').filter({ hasText: 'VECT' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.locator('.portfolio-table tbody tr').filter({ hasText: 'VECT' })).toBeVisible();

    // Validation for invalid quantity.
    await page.getByRole('button', { name: 'Manage portfolio' }).click();
    await dialog.getByLabel('Quantity').fill('0');
    await dialog.locator('.dialog-foot').getByRole('button', { name: /Save position|Update/ }).click();
    await expect(dialog.getByRole('alert')).toContainText('Quantity must be a positive number');
    await page.keyboard.press('Escape');

    expect(pageErrors).toEqual([]);
  });

  test('infrastructure scenario lab: service failure propagates and service detail loads charts and context', async ({ page }) => {
    await page.goto('/infrastructure');
    await expect(page.getByRole('heading', { name: 'Infrastructure Observatory', level: 1 })).toBeVisible();
    await expect(page.getByText('Simulated infrastructure metrics.').first()).toBeVisible();

    await page.getByRole('button', { name: 'Service Failure', exact: true }).click();
    await expect(page.locator('.infra-scenario-state')).toContainText('Service Failure');
    const paymentsRow = page.locator('.infra-table tbody tr').filter({ hasText: 'Payments API' });
    await expect(paymentsRow).toContainText('down', { timeout: 12_000 });
    await expect(paymentsRow).toContainText('%');

    await paymentsRow.getByRole('link').click();
    await expect(page).toHaveURL(/\/infrastructure\/payments-api$/);
    await expect(page.getByRole('heading', { name: 'Payments API', level: 1 })).toBeVisible();
    await expect(page.getByText('Performance history is session-scoped.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Latency percentiles' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Alert rules' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Related incidents' })).toBeVisible();
    await expect(page.locator('.detail-main canvas').first()).toBeVisible({ timeout: 10_000 });

    // A scenario change is reflected when the user returns to the normal scenario.
    await page.goto('/infrastructure');
    await page.getByRole('button', { name: 'Normal', exact: true }).click();
    await expect(page.locator('.infra-scenario-state')).toContainText('Normal');
    await expect(page.getByRole('heading', { name: 'Service telemetry' })).toBeVisible();
  });

  test('invalid service route shows a useful empty state', async ({ page }) => {
    await page.goto('/infrastructure/not-a-service');
    await expect(page.getByText('Service not found')).toBeVisible();
    await page.getByRole('link', { name: 'Back to Observatory' }).click();
    await expect(page.getByRole('heading', { name: 'Infrastructure Observatory', level: 1 })).toBeVisible();
  });
});
