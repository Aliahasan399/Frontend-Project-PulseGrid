import { expect, test } from '@playwright/test';

test.describe('alert and incident operations', () => {
  test('traffic spike triggers an alert and auto-incident that can be worked to resolution', async ({ page }) => {
    test.setTimeout(120_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/command-center');
    await expect(page.getByRole('heading', { name: 'Operations overview', level: 1 })).toBeVisible();
    await page.getByLabel('Active simulation scenario').selectOption('traffic-spike');
    await expect(page.locator('.cc-brief').getByText(/Traffic Spike/).first()).toBeVisible();

    await page.goto('/alerts');
    await expect(page.getByRole('heading', { name: 'Alert Center', level: 1 })).toBeVisible();

    // Wait for the engine to cross the sustained CPU threshold and open an alert.
    const firstAlert = page.locator('.alert-card').first();
    await expect(firstAlert).toBeVisible({ timeout: 35_000 });
    await expect(firstAlert).toContainText(/CPU|error|Error|latency|Latency|Memory/);
    await firstAlert.getByRole('button', { name: 'Acknowledge' }).click();
    await expect(page.getByRole('tab', { name: /Acknowledged/ })).toContainText('1');

    // The high/critical rule should have auto-opened a linked incident.
    await page.goto('/incidents');
    await expect(page.getByRole('heading', { name: 'Incident Management', level: 1 })).toBeVisible();
    const investigating = page.locator('.incident-row').filter({ hasText: 'Investigating' }).first();
    await expect(investigating).toBeVisible({ timeout: 15_000 });
    const incidentTitle = (await investigating.locator('.incident-row-title').innerText()).split('\n')[0]?.trim() ?? '';
    await investigating.click();

    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText('Linked alert')).toBeVisible();
    const incidentId = (await page.locator('.incident-row[data-incident-id]').filter({ hasText: incidentTitle }).first().getAttribute('data-incident-id')) ?? '';
    expect(incidentId).toMatch(/^inc_/);

    await drawer.getByLabel('Assigned owner').selectOption('Maya Chen');
    await drawer.getByLabel('Investigation note').fill('Confirmed synthetic CPU saturation during the traffic surge.');
    await drawer.getByRole('button', { name: 'Add note' }).click();
    await expect(drawer.getByText('Confirmed synthetic CPU saturation during the traffic surge.')).toBeVisible();

    await drawer.getByRole('button', { name: 'Move to Identified' }).click();
    await drawer.getByRole('button', { name: 'Move to Monitoring' }).click();
    await drawer.locator('.dialog-foot').getByRole('button', { name: 'Resolve incident' }).click();
    await expect(drawer.locator('.incident-detail-badges')).toContainText('Resolved');
    await expect(drawer.getByText('Incident resolved').first()).toBeVisible();

    // Resolve writes the workspace to IndexedDB asynchronously. Wait until the persisted
    // record (not just React state) reports Resolved, then reload to prove persistence.
    await page.waitForFunction(async (title) => {
      const record = await new Promise((resolve, reject) => {
        const request = indexedDB.open('pulsegrid-local', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const get = request.result.transaction('kv', 'readonly').objectStore('kv').get('pulsegrid.workspace.v1');
          get.onsuccess = () => resolve(get.result);
          get.onerror = () => reject(get.error);
        };
      });
      const workspace = record as { incidents?: Array<{ title: string; status: string }> } | undefined;
      return Boolean(workspace?.incidents?.some((incident) => incident.title === title && incident.status === 'resolved'));
    }, incidentTitle, { timeout: 10_000 });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Incident Management', level: 1 })).toBeVisible();
    await page.goto('/incidents');
    await expect(page.locator(`.incident-row[data-incident-id="${incidentId}"]`)).toContainText('Resolved', { timeout: 15_000 });
    expect(pageErrors).toEqual([]);
  });

  test('manual incident creation, alert rule creation and desktop permission opt-in', async ({ page }) => {
    await page.goto('/incidents');
    await page.getByRole('button', { name: 'New incident' }).click();
    const createDialog = page.getByRole('dialog', { name: 'Open a new incident' });
    await expect(createDialog).toBeVisible();
    await createDialog.getByLabel('Title').fill('Checkout latency watch');
    await createDialog.getByLabel('Description').fill('Manual synthetic incident created during the E2E verification pass.');
    await createDialog.getByLabel('Severity').selectOption('medium');
    await createDialog.getByLabel('Link to service').selectOption('payments-api');
    await createDialog.getByRole('button', { name: 'Open incident' }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByRole('heading', { name: 'Checkout latency watch' })).toBeVisible();
    await expect(drawer.getByText('Incident opened').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();

    await page.goto('/alerts');
    await page.getByRole('button', { name: 'New alert rule' }).first().click();
    const modal = page.getByRole('dialog', { name: 'Create alert rule' });
    await expect(modal).toBeVisible();
    // Submitting an empty form surfaces inline validation instead of creating a rule.
    await modal.getByRole('button', { name: 'Create rule' }).last().click();
    await expect(modal.getByText('Check the rule details')).toBeVisible();
    await modal.getByLabel('Rule name', { exact: true }).fill('NOVA momentum watch');
    await modal.getByLabel('Source scope', { exact: true }).selectOption('instrument');
    await modal.getByLabel('Target', { exact: true }).selectOption('NOVA');
    await modal.getByLabel('Metric', { exact: true }).selectOption('priceChangePct');
    await modal.getByLabel('Condition', { exact: true }).selectOption('changePct');
    await modal.getByLabel('Threshold', { exact: true }).fill('1.5');
    await modal.getByRole('button', { name: 'Create rule' }).last().click();
    await expect(page.locator('.rule-row').filter({ hasText: 'NOVA momentum watch' })).toBeVisible();

    // Desktop notifications must not be requested automatically; toggling the switch triggers the request.
    await expect(page.getByRole('switch', { name: 'Desktop notifications' })).toHaveAttribute('aria-checked', 'false');
    await page.getByRole('switch', { name: 'Desktop notifications' }).click();
    await expect(page.getByText(/Permission:/)).toBeVisible();
  });
});
