import { expect, test } from '@playwright/test';

test.describe('navigation, appearance and command palette', () => {
  test('all workspaces load, theme persists, and the command palette navigates', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');
    await expect(page).toHaveURL(/\/command-center$/);
    await expect(page.getByRole('heading', { name: 'Operations overview', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: /Live.*Activate to pause/ })).toBeVisible();

    const destinations: Array<[string, string]> = [
      ['Market Intelligence', 'Market Intelligence'],
      ['Infrastructure Observatory', 'Infrastructure Observatory'],
      ['Stream Explorer', 'Stream Explorer'],
      ['Alert Center', 'Alert Center'],
      ['Incident Management', 'Incident Management'],
      ['Session Replay', 'Session Replay'],
      ['Performance Laboratory', 'Performance Laboratory'],
      ['Engineering Showcase', 'How PulseGrid works'],
      ['Settings', 'Workspace settings'],
      ['Command Center', 'Operations overview'],
    ];

    for (const [linkName, heading] of destinations) {
      await page.getByRole('link', { name: linkName, exact: true }).first().click();
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
    }

    // Theme switching persists across a reload.
    await page.getByRole('link', { name: 'Settings', exact: true }).first().click();
    await page.getByRole('button', { name: 'Light', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.getByRole('heading', { name: 'Workspace settings', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Accent selection updates the root token and persists.
    await page.getByRole('button', { name: /Signal cyan/ }).click();
    await expect(page.locator('html')).toHaveAttribute('data-accent', 'cyan');
    await page.getByRole('button', { name: /Volt lime/ }).click();
    await expect(page.locator('html')).toHaveAttribute('data-accent', 'volt');

    // Command palette: Ctrl+K opens, entity search navigates with Enter.
    await page.keyboard.press('Control+k');
    const combobox = page.getByRole('combobox', { name: /Search commands and workspace entities/ });
    await expect(combobox).toBeVisible();
    await combobox.fill('payments');
    await expect(page.getByRole('listbox')).toContainText('Payments API');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/infrastructure\/payments-api$/);
    await expect(page.getByRole('heading', { name: 'Payments API', level: 1 })).toBeVisible();

    // Command mode with '>' prefix and Escape focus handling.
    await page.keyboard.press('Control+k');
    const secondCombo = page.getByRole('combobox', { name: /Search commands and workspace entities/ });
    await secondCombo.fill('>pause streams');
    await expect(page.getByRole('option', { name: /Pause streams/ })).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.palette-dialog')).not.toHaveAttribute('open');
    await expect(secondCombo).toBeHidden();

    expect(pageErrors).toEqual([]);
  });

  test('topbar pause/resume and refresh controls work with keyboard labels', async ({ page }) => {
    await page.goto('/command-center');
    await expect(page.getByRole('heading', { name: 'Operations overview', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Pause streams' }).click();
    await expect(page.getByRole('button', { name: /Paused.*Activate to resume/ })).toBeVisible();
    await page.getByRole('button', { name: 'Resume streams' }).click();
    await expect(page.getByRole('button', { name: /Live stream/ })).toBeVisible();
    await page.getByRole('button', { name: 'Refresh dashboard snapshot' }).click();
    await expect(page.getByRole('heading', { name: 'Operations overview', level: 1 })).toBeVisible();
  });
});
