import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.describe('stream explorer, replay and performance lab', () => {
  test('stream explorer virtualises rows, inspects JSON, exports, saves filters and validates WebSocket URLs', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/stream');
    await expect(page.getByRole('heading', { name: 'Stream Explorer', level: 1 })).toBeVisible();

    const firstRow = page.locator('.stream-row').first();
    await expect(firstRow).toBeVisible({ timeout: 15_000 });
    const renderedRows = await page.locator('.stream-row').count();
    expect(renderedRows).toBeGreaterThan(2);
    expect(renderedRows).toBeLessThan(80); // virtualised, never the full retained buffer

    // Search filters rows and opening a row shows raw JSON.
    const search = page.getByLabel('Search retained events');
    await search.fill('NOVA');
    await expect(page.locator('.stream-row').first()).toContainText('NOVA', { timeout: 15_000 });
    await page.locator('.stream-row').first().getByRole('button', { name: /Inspect event/ }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByText('Raw JSON inspection')).toBeVisible();
    await expect(drawer.locator('pre.json-block')).toContainText('"payload"');
    await drawer.getByRole('button', { name: 'Copy JSON' }).click();
    await expect(page.locator('.toast')).toContainText(/copied|Copy unavailable/);
    await drawer.getByRole('button', { name: 'Close', exact: true }).click();
    await search.fill('');
    await expect(firstRow).toBeVisible({ timeout: 10_000 });

    // Row selection + filtered CSV export.
    await page.locator('.stream-row').first().getByRole('checkbox').check();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Filtered CSV' }).click(),
    ]);
    const filePath = await download.path();
    const csv = readFileSync(filePath, 'utf8');
    expect(csv.split('\r\n')[0]).toContain('processing_status');
    expect(csv.split('\r\n').length).toBeGreaterThan(2);
    expect(download.suggestedFilename()).toMatch(/pulsegrid-events-filtered-.*\.csv/);

    // Saved filter persists across reload.
    await search.fill('request.failed');
    await page.getByRole('button', { name: /^Save filter/ }).click();
    const saveDialog = page.getByRole('dialog', { name: 'Save current filter' });
    await expect(saveDialog).toBeVisible();
    await saveDialog.getByLabel('Filter name').fill('Failures');
    await saveDialog.locator('.dialog-foot').getByRole('button', { name: 'Save filter' }).click();
    await expect(page.getByRole('button', { name: 'Failures', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Failures', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Failures', exact: true }).click();
    await expect(page.getByLabel('Search retained events')).toHaveValue('request.failed');
    await page.getByRole('button', { name: 'Clear filters' }).first().click();

    // Column visibility menu.
    await page.locator('details.dropdown summary').click();
    await expect(page.locator('.dropdown-panel')).toBeVisible();
    await page.locator('.dropdown-panel').getByLabel('Event ID').check();
    await expect(page.locator('.stream-head')).toContainText('Event ID');
    await page.locator('details.dropdown summary').click();

    // WebSocket URL validation inside the optional external source dialog.
    await page.getByRole('button', { name: 'Connect WebSocket' }).click();
    const wsDialog = page.getByRole('dialog', { name: 'Connect external WebSocket' });
    await expect(wsDialog).toBeVisible();
    await wsDialog.getByLabel('WebSocket endpoint').fill('http://localhost:8787/stream');
    await wsDialog.getByRole('button', { name: 'Connect endpoint' }).click();
    await expect(wsDialog.getByRole('alert')).toContainText('Only ws:// and wss://');
    await page.keyboard.press('Escape');

    // Pause ingestion so the cleared buffer stays empty long enough to assert the empty state.
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();
    await page.waitForTimeout(700);

    // Clear retained history with confirmation.
    const historyBefore = await page.locator('.stream-stat').first().innerText();
    expect(historyBefore).toMatch(/\d/);
    await page.getByRole('button', { name: 'Clear history' }).click();
    const confirm = page.getByRole('dialog', { name: 'Clear retained event history?' });
    await confirm.getByRole('button', { name: /^Clear [\d,]+ events$/ }).click();
    await expect(page.locator('.stream-empty')).toContainText('No retained events yet');
  });

  test('replay plays, pauses, scrubs, changes speed and round-trips an exported recording', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await page.goto('/replay');
    await expect(page.getByRole('heading', { name: 'Session Replay', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Baseline · Normal Operations' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('REPLAY MODE').first()).toBeVisible();

    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForTimeout(1600);
    const clockText = await page.locator('.replay-clock strong').innerText();
    expect(clockText).not.toBe('00:00');
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const pausedClock = await page.locator('.replay-clock strong').innerText();
    await page.waitForTimeout(600);
    await expect(page.locator('.replay-clock strong')).toHaveText(pausedClock);

    // Scrubber seeks deterministically.
    await page.locator('#replay-timeline').fill('30000');
    await expect(page.locator('.replay-clock strong')).toHaveText('00:30');
    await expect(page.locator('.replay-event-row').first()).toBeVisible();
    await expect(page.getByRole('button', { name: '2×', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '2×', exact: true }).click();
    await expect(page.getByRole('button', { name: '2×', exact: true })).toHaveAttribute('aria-pressed', 'true');

    // Select the outage session and scrub into the incident window: payments-api must be down.
    await page.getByRole('button', { name: /Incident · Payment Service Outage/ }).click();
    await expect(page.locator('.replay-player')).toContainText('Payment Service Outage', { timeout: 15_000 });
    await page.locator('#replay-timeline').fill('25000');
    await expect(page.locator('.replay-services')).toContainText('payments-api');
    await expect(page.locator('.replay-services')).toContainText('down');

    // Export and import round-trip.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export recording' }).click(),
    ]);
    const exportPath = testInfo.outputPath('replay-export.json');
    await download.saveAs(exportPath);
    const exported = JSON.parse(readFileSync(exportPath, 'utf8')) as { kind: string; recording: { frames: unknown[] } };
    expect(exported.kind).toBe('pulsegrid.replay');
    expect(exported.recording.frames.length).toBeGreaterThan(0);

    await page.locator('input[type=file]').setInputFiles(exportPath);
    await expect(page.locator('.toast').last()).toContainText(/Imported ·/, { timeout: 20_000 });
    await expect(page.locator('.session-row').filter({ hasText: 'Imported' }).first()).toBeVisible();
  });

  test('performance lab measures an optimized run and a naive run, persists history and exports JSON', async ({ page }) => {
    test.setTimeout(150_000);
    await page.goto('/performance');
    await expect(page.getByRole('heading', { name: 'Performance Laboratory', level: 1 })).toBeVisible();
    await expect(page.getByText('Requested workload is not achieved throughput.')).toBeVisible();

    await page.locator('.lab-config').getByRole('button', { name: 'Start optimized run' }).click();
    await expect(page.getByText('Completed', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.lab-results-grid')).toContainText('Generated /s');
    const historyRows = page.locator('.lab-history-table tbody tr');
    await expect(historyRows).toHaveCount(1);
    await expect(historyRows.first()).toContainText('Optimized');
    const statValues = await page.locator('.lab-stat-grid strong').allInnerTexts();
    expect(statValues.some((value) => /\d/.test(value) && value !== '—')).toBe(true);

    // Export history JSON and verify the measured run is inside.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export JSON' }).click(),
    ]);
    const exportPath = await download.path();
    const parsed = JSON.parse(readFileSync(exportPath, 'utf8')) as {
      runs: Array<{ mode: string; requestedRate: number; generatedRate: number; processedRate: number; samples: unknown[] }>;
    };
    expect(parsed.runs).toHaveLength(1);
    expect(parsed.runs[0]?.mode).toBe('optimized');
    expect(parsed.runs[0]?.requestedRate).toBe(10_000);
    expect(parsed.runs[0]?.generatedRate).toBeGreaterThan(1000);
    expect(parsed.runs[0]?.processedRate).toBeGreaterThan(1000);
    expect(parsed.runs[0]?.samples.length).toBeGreaterThan(5);
    expect(download.suggestedFilename()).toMatch(/pulsegrid-benchmarks-.*\.json/);

    // Naive mode: selecting it lowers the 10k target to the safe 1,000/s cap.
    await page.getByRole('button', { name: 'Naive main thread', exact: true }).click();
    await expect(page.getByLabel('Requested event rate')).toHaveValue('1000');
    await page.getByRole('button', { name: 'Start naive run' }).click();
    await expect(page.getByText('Completed', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.lab-history-table tbody tr')).toHaveCount(2);
    await expect(page.locator('.lab-history-table tbody tr').first()).toContainText('Naive');

    // Selecting a saved row switches the detailed view; history survives reload.
    await page.locator('.lab-history-table tbody tr').nth(1).getByRole('button').first().click();
    await expect(page.locator('.banner-accent')).toContainText('Viewing saved run');
    await page.reload();
    await expect(page.locator('.lab-history-table tbody tr')).toHaveCount(2);
  });
});
