import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const BASE = process.env.PULSEGRID_URL ?? 'http://localhost:4173';
const OUT = 'docs/screenshots';
let server = null;

async function waitForServer(url, attempts = 40) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      // Not ready yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

try {
  const response = await fetch(BASE);
  if (!response.ok) throw new Error('not ok');
} catch {
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173', '--strictPort'], {
    stdio: 'ignore',
    windowsHide: true,
  });
  if (!(await waitForServer(BASE))) throw new Error('Preview server did not start');
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-precise-memory-info'] });
const errors = [];

async function makePage(context) {
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`${page.url()} :: ${error.message}`));
  return page;
}

async function shot(page, fileName, fullPage = true) {
  await page.waitForTimeout(700);
  const path = `${OUT}/${fileName}`;
  await page.screenshot({ path, fullPage, animations: 'disabled' });
  console.log('captured', fileName);
}

// 1. Desktop dark workspace.
const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await makePage(desktop);

await page.goto(`${BASE}/command-center`);
await page.waitForSelector('main h1');
await page.locator('.cc-kpis').waitFor({ timeout: 15000 });
await page.waitForTimeout(2200);
await shot(page, '01-command-center.png');

// Arm the traffic-spike scenario so alerts and incidents are real, not staged.
await page.getByLabel('Active simulation scenario').selectOption('traffic-spike');
await page.waitForTimeout(900);
await shot(page, '01b-command-center-traffic-spike.png');

await page.goto(`${BASE}/markets`);
await page.locator('.market-chart canvas').first().waitFor({ timeout: 15000 });
await page.waitForTimeout(1600);
await shot(page, '02-market-intelligence.png');

await page.goto(`${BASE}/infrastructure`);
await page.locator('.infra-table').waitFor({ timeout: 15000 });
await page.getByRole('button', { name: 'Latency Surge', exact: true }).click();
await page.waitForTimeout(9000);
await shot(page, '03-infrastructure-observatory.png');

await page.goto(`${BASE}/infrastructure/payments-api`);
await page.locator('.detail-main canvas').first().waitFor({ timeout: 20000 });
await page.waitForTimeout(1400);
await shot(page, '04-service-detail.png');

await page.goto(`${BASE}/stream`);
await page.locator('.stream-row').first().waitFor({ timeout: 15000 });
await page.waitForTimeout(1400);
await shot(page, '05-stream-explorer.png');

// Return to the dashboard and wait until the traffic-spike alert has actually fired.
await page.goto(`${BASE}/command-center`);
await page.waitForSelector('main h1');
if ((await page.getByLabel('Active simulation scenario').inputValue()) !== 'traffic-spike') {
  await page.getByLabel('Active simulation scenario').selectOption('traffic-spike');
}
await page.goto(`${BASE}/alerts`);
await page.locator('.alert-card').first().waitFor({ timeout: 40_000 });
await page.waitForTimeout(900);
await shot(page, '06-alert-center.png');

await page.goto(`${BASE}/incidents`);
const openIncident = page.locator('.incident-row').filter({ hasText: 'Investigating' }).first();
await openIncident.waitFor({ timeout: 15_000 });
await openIncident.click();
const incidentDrawer = page.getByRole('dialog');
await incidentDrawer.waitFor();
await incidentDrawer.locator('.incident-linked-alert').waitFor();
await page.waitForTimeout(500);
await shot(page, '07-incident-management.png', false);
await page.keyboard.press('Escape');

await page.goto(`${BASE}/replay`);
await page.locator('.replay-player').waitFor({ timeout: 20000 });
await page.getByRole('button', { name: /Incident · Flash Traffic Spike/ }).click();
await page.waitForTimeout(1400);
await page.locator('#replay-timeline').fill('32000');
await page.waitForTimeout(500);
await shot(page, '08-session-replay.png');

await page.goto(`${BASE}/performance`);
await page.waitForSelector('main h1');
await page.locator('.lab-config').getByRole('button', { name: 'Start optimized run' }).click();
await page.getByText('Completed', { exact: true }).first().waitFor({ timeout: 30000 });
await page.waitForTimeout(4800);
await shot(page, '09-performance-laboratory.png');

await page.goto(`${BASE}/engineering`);
await page.waitForSelector('main h1');
await page.locator('.eng-bench-row').first().waitFor({ timeout: 10000 });
await page.waitForTimeout(700);
await shot(page, '10-engineering-showcase.png');

await page.goto(`${BASE}/settings`);
await page.waitForSelector('main h1');
await shot(page, '11-settings.png');

// Light theme in a fresh local workspace (no persisted alerts from the dark-theme flow).
const lightContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const lightPage = await makePage(lightContext);
await lightPage.goto(`${BASE}/settings`);
await lightPage.getByRole('button', { name: 'Light', exact: true }).click();
await lightPage.waitForTimeout(300);
await lightPage.goto(`${BASE}/command-center`);
await lightPage.waitForSelector('main h1');
await lightPage.waitForTimeout(1800);
await shot(lightPage, '12-light-command-center.png');
await lightPage.goto(`${BASE}/markets`);
await lightPage.locator('.market-chart canvas').first().waitFor({ timeout: 15000 });
await lightPage.waitForTimeout(1300);
await shot(lightPage, '12b-light-market-intelligence.png');
await lightContext.close();
await desktop.close();

// Mobile layout.
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const mobilePage = await makePage(mobile);
await mobilePage.goto(`${BASE}/command-center`);
await mobilePage.waitForSelector('main h1');
await mobilePage.waitForTimeout(1800);
await shot(mobilePage, '13-mobile-command-center.png', false);
await mobilePage.locator('.mobile-nav').getByRole('link', { name: 'Markets' }).click();
await mobilePage.locator('.market-chart canvas').first().waitFor({ timeout: 15000 });
await mobilePage.waitForTimeout(1300);
await shot(mobilePage, '14-mobile-market-intelligence.png', false);
await mobilePage.locator('.mobile-nav').getByRole('button', { name: 'More' }).click();
await mobilePage.getByRole('dialog', { name: 'All workspaces' }).waitFor();
await mobilePage.waitForTimeout(400);
await shot(mobilePage, '15-mobile-more-drawer.png', false);
await mobile.close();

await browser.close();
if (server) server.kill();
if (errors.length > 0) {
  console.error('Page errors during screenshot capture:', errors);
  process.exitCode = 1;
} else {
  console.log('All screenshots captured without page errors.');
}
