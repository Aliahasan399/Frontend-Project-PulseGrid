import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const base = process.env.PULSEGRID_URL ?? 'http://localhost:4173';
const outDir = process.env.SMOKE_DIR ?? 'D:/ra-temp/tmp/opencode/pulsegrid-smoke';
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-precise-memory-info'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(`${page.url()} :: ${message.text()}`);
});
page.on('pageerror', (error) => pageErrors.push(`${page.url()} :: ${error.message}`));

const routes = [
  ['/command-center', 'command-center'],
  ['/markets', 'markets'],
  ['/infrastructure', 'infrastructure'],
  ['/infrastructure/payments-api', 'service-detail'],
  ['/stream', 'stream'],
  ['/alerts', 'alerts'],
  ['/incidents', 'incidents'],
  ['/replay', 'replay'],
  ['/performance', 'performance'],
  ['/settings', 'settings'],
  ['/engineering', 'engineering'],
];

for (const [route, name] of routes) {
  const response = await page.goto(`${base}${route}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('main h1', { timeout: 15000 });
  await page.waitForTimeout(name === 'replay' ? 2500 : 1300);
  const heading = await page.locator('main h1').first().innerText();
  const bodyWidth = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: false });
  console.log(`${response?.status()} ${route} -> "${heading}" overflow=${bodyWidth.scroll > bodyWidth.client ? 'YES' : 'no'}`);
}

console.log('consoleErrors:', consoleErrors.length);
consoleErrors.slice(0, 12).forEach((error) => console.log('  ', error));
console.log('pageErrors:', pageErrors.length);
pageErrors.slice(0, 12).forEach((error) => console.log('  ', error));
await browser.close();
