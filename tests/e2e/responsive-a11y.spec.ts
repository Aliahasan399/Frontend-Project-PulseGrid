import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const ROUTES: Array<[string, string]> = [
  ['/command-center', 'Operations overview'],
  ['/markets', 'Market Intelligence'],
  ['/infrastructure', 'Infrastructure Observatory'],
  ['/stream', 'Stream Explorer'],
  ['/alerts', 'Alert Center'],
  ['/incidents', 'Incident Management'],
  ['/replay', 'Session Replay'],
  ['/performance', 'Performance Laboratory'],
  ['/settings', 'Workspace settings'],
  ['/engineering', 'How PulseGrid works'],
];

test.describe('responsive layouts', () => {
  for (const viewport of [
    { name: 'mobile', width: 390, height: 844 },
    { name: 'tablet', width: 768, height: 1024 },
  ]) {
    test(`no page-level horizontal overflow at ${viewport.name} (${viewport.width}px)`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      for (const [route, heading] of ROUTES) {
        await page.goto(route);
        await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
        if (route === '/replay') {
          await expect(page.locator('.replay-player')).toBeVisible({ timeout: 15_000 });
        }
        await page.waitForTimeout(route === '/stream' ? 700 : 150);
        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(
          metrics.scrollWidth - metrics.clientWidth,
          `${route} overflows horizontally at ${viewport.width}px (${metrics.scrollWidth} > ${metrics.clientWidth})`,
        ).toBeLessThanOrEqual(1);
      }
    });
  }

  test('mobile bottom navigation and More drawer navigate the workspace', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/command-center');
    await expect(page.locator('.mobile-nav')).toBeVisible();
    await expect(page.locator('.sidebar')).toBeHidden();
    await page.locator('.mobile-nav').getByRole('link', { name: 'Markets' }).click();
    await expect(page).toHaveURL(/\/markets$/);
    await expect(page.getByRole('heading', { name: 'Market Intelligence', level: 1 })).toBeVisible();
    await page.locator('.mobile-nav').getByRole('button', { name: 'More' }).click();
    const drawer = page.getByRole('dialog', { name: 'All workspaces' });
    await expect(drawer).toBeVisible();
    await drawer.getByRole('link', { name: 'Alert Center' }).click();
    await expect(page).toHaveURL(/\/alerts$/);
    await expect(page.getByRole('heading', { name: 'Alert Center', level: 1 })).toBeVisible();
  });

  test('keyboard skip link becomes visible on focus and main content is reachable', async ({ page, browserName }) => {
    await page.goto('/command-center');
    await expect(page.getByRole('heading', { name: 'Operations overview', level: 1 })).toBeVisible();
    const skipLink = page.getByRole('link', { name: 'Skip to main content' });
    if (browserName === 'webkit') {
      // WebKit/Safari excludes hyperlinks from the default Tab cycle unless full keyboard access is enabled.
      // Verify the skip link still becomes visible and activates when focused.
      await skipLink.focus();
    } else {
      await page.keyboard.press('Tab');
    }
    await expect(skipLink).toBeFocused();
    await expect(skipLink).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
  });
});

test.describe('automated accessibility (axe-core, WCAG 2.1 A/AA)', () => {
  test('key workspaces have no serious or critical WCAG violations', async ({ page }) => {
    test.setTimeout(150_000);
    const failures: string[] = [];
    for (const [route, heading] of ROUTES) {
      await page.goto(route);
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
      if (route === '/replay') {
        await expect(page.locator('.replay-player')).toBeVisible({ timeout: 15_000 });
      }
      await page.waitForTimeout(route === '/stream' ? 900 : 250);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const blocking = results.violations.filter((violation) => violation.impact === 'serious' || violation.impact === 'critical');
      for (const violation of blocking) {
        failures.push(
          `${route}: [${violation.impact}] ${violation.id} — ${violation.help} (${violation.nodes.length} nodes; e.g. ${violation.nodes[0]?.target.join(' ')})`,
        );
      }
      const moderate = results.violations.filter((violation) => violation.impact !== 'serious' && violation.impact !== 'critical');
      if (moderate.length > 0) {
        console.log(`axe moderate on ${route}: ${moderate.map((violation) => `${violation.id}(${violation.nodes.length})`).join(', ')}`);
      }
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });

  test('light theme command center and settings pass the same WCAG scan', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Light', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const failures: string[] = [];
    for (const [route, heading] of [
      ['/settings', 'Workspace settings'],
      ['/command-center', 'Operations overview'],
      ['/stream', 'Stream Explorer'],
    ] as Array<[string, string]>) {
      await page.goto(route);
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
      await page.waitForTimeout(route === '/stream' ? 900 : 300);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const blocking = results.violations.filter((violation) => violation.impact === 'serious' || violation.impact === 'critical');
      for (const violation of blocking) {
        failures.push(
          `${route} (light): [${violation.impact}] ${violation.id} — ${violation.help} (${violation.nodes.length} nodes; e.g. ${violation.nodes[0]?.target.join(' ')})`,
        );
      }
    }
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    expect(failures, failures.join('\n')).toEqual([]);
  });
});
