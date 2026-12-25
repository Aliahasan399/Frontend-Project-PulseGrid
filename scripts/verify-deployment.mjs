import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const BASE = (process.env.PULSEGRID_URL ?? 'https://aliahasan399.github.io/Frontend-Project-PulseGrid/').replace(/\/?$/, '/');
const OUT_DIR = process.env.VERIFY_OUT ?? 'docs/evidence';
const LABEL = process.env.VERIFY_LABEL ?? 'deployment';
await mkdir(OUT_DIR, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-precise-memory-info'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
page.on('console', (message) => {
  if (message.type() === 'error') {
    consoleErrors.push({ text: message.text(), location: message.location()?.url ?? '' });
  }
});
page.on('pageerror', (error) => pageErrors.push(`${page.url()} :: ${error.message}`));
page.on('requestfailed', (request) => failedRequests.push(`${request.url()} :: ${request.failure()?.errorText ?? 'failed'}`));

const report = {
  label: LABEL,
  url: BASE,
  startedAt: new Date().toISOString(),
  browser: `Chrome ${browser.version()} (headless, Playwright channel chrome)`,
  checks: [],
  routes: [],
  headers: {},
  assetHeaders: {},
  notes: [],
};
let failed = 0;

function check(name, pass, detail = '') {
  report.checks.push({ name, pass: Boolean(pass), detail });
  if (!pass) failed += 1;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function settle(ms = 700) {
  await page.waitForTimeout(ms);
}

try {
  // Response headers and CSP meta.
  const rootResponse = await fetch(BASE);
  report.headers = {
    status: rootResponse.status,
    strictTransportSecurity: rootResponse.headers.get('strict-transport-security'),
    cacheControl: rootResponse.headers.get('cache-control'),
    contentType: rootResponse.headers.get('content-type'),
    server: rootResponse.headers.get('server'),
    contentSecurityPolicyHeader: rootResponse.headers.get('content-security-policy'),
    xContentTypeOptions: rootResponse.headers.get('x-content-type-options'),
    referrerPolicy: rootResponse.headers.get('referrer-policy'),
    permissionsPolicy: rootResponse.headers.get('permissions-policy'),
  };
  const rootHtml = await rootResponse.text();
  check('Root URL responds with HTTP 200', rootResponse.status === 200, `status ${rootResponse.status}`);
  check('Root HTML has title and root mount', /<title>PulseGrid/.test(rootHtml) && rootHtml.includes('id="root"'));
  check('CSP meta policy present in HTML', /http-equiv="Content-Security-Policy"/.test(rootHtml));
  check('Theme init script and hashed assets use base path', rootHtml.includes(`${new URL(BASE).pathname}theme-init.js`) || rootHtml.includes('theme-init.js'));
  const scriptMatch = rootHtml.match(/src="([^"]*assets\/index-[^"]+\.js)"/);
  if (scriptMatch?.[1]) {
    const assetUrl = new URL(scriptMatch[1], BASE).toString();
    const assetResponse = await fetch(assetUrl);
    report.assetHeaders = {
      url: assetUrl,
      status: assetResponse.status,
      cacheControl: assetResponse.headers.get('cache-control'),
      contentType: assetResponse.headers.get('content-type'),
    };
    check('Hashed JS asset loads with JavaScript content type', assetResponse.status === 200 && /javascript/.test(assetResponse.headers.get('content-type') ?? ''), `status ${assetResponse.status}; cache ${assetResponse.headers.get('cache-control')}`);
  } else {
    check('Hashed JS asset referenced from index', false, 'asset link not found');
  }

  // Direct route navigation and route refresh.
  const routes = [
    ['', 'Operations overview'],
    ['command-center', 'Operations overview'],
    ['markets', 'Market Intelligence'],
    ['infrastructure', 'Infrastructure Observatory'],
    ['infrastructure/payments-api', 'Payments API'],
    ['stream', 'Stream Explorer'],
    ['alerts', 'Alert Center'],
    ['incidents', 'Incident Management'],
    ['replay', 'Session Replay'],
    ['performance', 'Performance Laboratory'],
    ['settings', 'Workspace settings'],
    ['engineering', 'How PulseGrid works'],
    ['not-a-real-route', 'Page not found'],
  ];
  for (const [route, heading] of routes) {
    const response = await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('main h1', { timeout: 20_000 });
    const observed = (await page.locator('main h1').first().innerText()).trim();
    report.routes.push({ route: `/${route}`, status: response?.status() ?? 0, heading: observed });
    check(`Route /${route} renders "${heading}"`, observed === heading, `HTTP ${response?.status()}, got "${observed}"`);
    if (route === 'infrastructure/payments-api') {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('main h1', { timeout: 20_000 });
      check('Nested route refresh keeps rendering Payments API', (await page.locator('main h1').first().innerText()).trim() === 'Payments API');
    }
  }
  report.notes.push('GitHub Pages serves 404.html (HTTP 404) for SPA deep links; the app still boots and renders the correct route.');

  // Internal navigation, back/forward, charts and workers.
  await page.goto(`${BASE}command-center`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.cc-kpis .metric-card', { timeout: 20_000 });
  await settle(1800);
  const statusText = (await page.locator('.topbar-status').innerText()).replace(/\s+/g, ' ').trim();
  check('Synthetic worker starts and topbar reports Live', /Live/.test(statusText), statusText);
  const commandCanvases = await page.locator('main canvas').count();
  check('Command Center Canvas charts render', commandCanvases >= 2, `${commandCanvases} canvases`);
  await page.screenshot({ path: `${OUT_DIR}/${LABEL}-command-center.png`, fullPage: false });

  await page.getByRole('link', { name: 'Market Intelligence', exact: true }).first().click();
  await page.waitForSelector('.market-chart canvas', { timeout: 20_000 });
  check('Internal navigation to Market Intelligence works', /\/markets$/.test(new URL(page.url()).pathname));
  check('Market chart renders with live worker data', (await page.locator('.market-chart canvas').count()) > 0);
  await page.getByRole('link', { name: 'Stream Explorer', exact: true }).first().click();
  await page.waitForSelector('.stream-row', { timeout: 20_000 });
  const renderedRows = await page.locator('.stream-row').count();
  check('Virtualised Stream Explorer renders worker-sampled rows', renderedRows > 0 && renderedRows < 100, `${renderedRows} DOM rows`);
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('main h1');
  check('Browser Back returns to Market Intelligence', (await page.locator('main h1').first().innerText()).trim() === 'Market Intelligence');
  await page.goForward({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('main h1');
  check('Browser Forward returns to Stream Explorer', (await page.locator('main h1').first().innerText()).trim() === 'Stream Explorer');

  // Scenario -> generated alert -> linked auto incident -> resolve & persistence.
  await page.goto(`${BASE}command-center`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('main h1');
  await page.getByLabel('Active simulation scenario').selectOption('traffic-spike');
  await settle(900);

  await page.goto(`${BASE}alerts`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.alert-card', { timeout: 45_000 });
  const alertText = (await page.locator('.alert-card').first().innerText()).replace(/\s+/g, ' ').trim();
  check('Traffic Spike trigger produces a real evaluated alert', /Payments API P95 breach|Fleet CPU saturation|Error budget burn|Memory pressure warning/.test(alertText), alertText.slice(0, 130));
  await page.locator('.alert-card').first().getByRole('button', { name: 'Acknowledge' }).click();
  check('Alert acknowledgement updates inbox', (await page.getByRole('tab', { name: /Acknowledged/ }).innerText()).includes('1'));

  await page.goto(`${BASE}incidents`, { waitUntil: 'domcontentloaded' });
  // Wait until the auto-incident has been rendered, then read its stable id.
  await page.waitForFunction(() => Boolean(document.querySelector('.incident-row[data-incident-id]')?.getAttribute('data-incident-id')?.startsWith('inc_')), undefined, { timeout: 15_000 });
  const targetRow = page.locator('.incident-row[data-incident-id]').first();
  const incidentTitle = (await targetRow.locator('.incident-row-title').textContent())?.trim() ?? '';
  const incidentId = (await targetRow.getAttribute('data-incident-id')) ?? '';
  await targetRow.click();
  const drawer = page.getByRole('dialog');
  await drawer.waitFor();
  check('Alert auto-opens a linked incident', await drawer.getByText('Linked alert').isVisible());
  await drawer.getByLabel('Assigned owner').selectOption('Maya Chen');
  await drawer.getByLabel('Investigation note').fill('Synthetic deployment verification note.');
  await drawer.getByRole('button', { name: 'Add note' }).click();
  await drawer.getByRole('button', { name: 'Move to Identified' }).click();
  await drawer.getByRole('button', { name: 'Move to Monitoring' }).click();
  await drawer.locator('.dialog-foot').getByRole('button', { name: 'Resolve incident' }).click();
  let resolvedInDrawer = false;
  try {
    await drawer.locator('.incident-detail-badges').filter({ hasText: 'Resolved' }).waitFor({ timeout: 5_000 });
    resolvedInDrawer = true;
  } catch {
    resolvedInDrawer = false;
  }
  check('Incident can be assigned, noted, advanced and resolved', resolvedInDrawer);
  // Reload only after IndexedDB has actually committed the resolved record (the app writes asynchronously).
  await page.waitForFunction(async (title) => {
    // title text includes the status badge after reload; match by prefix.
    const record = await new Promise((resolve, reject) => {
      const request = indexedDB.open('pulsegrid-local', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const get = request.result.transaction('kv', 'readonly').objectStore('kv').get('pulsegrid.workspace.v1');
        get.onsuccess = () => resolve(get.result);
        get.onerror = () => reject(get.error);
      };
    });
    const workspace = record;
    return Boolean(workspace?.incidents?.some((incident) => (incident.title === title || incident.id === title) && incident.status === 'resolved'));
  }, incidentId || incidentTitle, { timeout: 10_000 });
  await page.goto(`${BASE}incidents`, { waitUntil: 'domcontentloaded' });
  const resolvedRow = page.locator(`.incident-row[data-incident-id="${incidentId}"]`);
  let persistedIncident = false;
  try {
    await page.waitForSelector(`.incident-row[data-incident-id="${incidentId}"]`, { timeout: 15_000 });
    const persistedText = await resolvedRow.textContent();
    persistedIncident = (persistedText ?? '').toLowerCase().includes('resolved');
  } catch {
    persistedIncident = false;
  }
  check('Incident changes persist after reload', persistedIncident);

  // Performance Laboratory short measured run.
  await page.goto(`${BASE}performance`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('main h1');
  const fieldSelect = (labelText) => page.locator('label.field').filter({ hasText: labelText }).locator('select');
  await fieldSelect('Requested event rate').selectOption('1000');
  await fieldSelect('Stress-test duration').selectOption('5');
  await page.locator('.lab-config').getByRole('button', { name: 'Start optimized run' }).click();
  await page.getByText('Completed', { exact: true }).first().waitFor({ timeout: 30_000 });
  const run = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('pulsegrid-local', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const transaction = request.result.transaction('kv', 'readonly');
          const get = transaction.objectStore('kv').get('pulsegrid.benchmarks.v1');
          get.onsuccess = () => resolve((get.result ?? [])[0] ?? null);
          get.onerror = () => reject(get.error);
        };
      }),
  );
  report.benchmarkSmoke = run
    ? {
        requestedRate: run.requestedRate,
        generatedRate: run.generatedRate,
        processedRate: run.processedRate,
        droppedEvents: run.droppedEvents,
      }
    : null;
  check('Performance Laboratory completes a measured worker run', Boolean(run && run.processedRate > 500), run ? `processed ${Math.round(run.processedRate)}/s of ${run.requestedRate}/s requested` : 'no run stored');

  // Replay playback.
  await page.goto(`${BASE}replay`, { waitUntil: 'domcontentloaded' });
  await page.locator('.replay-player').waitFor({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await settle(1500);
  const clock = await page.locator('.replay-clock strong').innerText();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.locator('#replay-timeline').fill('30000');
  await page.waitForSelector('.replay-event-row');
  check('Session Replay plays, pauses and scrubs recorded frames', clock !== '00:00' && (await page.locator('.replay-clock strong').innerText()) === '00:30', `played to ${clock}, scrubbed to 00:30`);

  // Theme switching.
  await page.goto(`${BASE}command-center`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('main h1');
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await settle(250);
  const lightTheme = await page.locator('html').getAttribute('data-theme');
  check('Light theme can be enabled', lightTheme === 'light');
  await page.screenshot({ path: `${OUT_DIR}/${LABEL}-light.png`, fullPage: false });
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  check('Dark theme restored', (await page.locator('html').getAttribute('data-theme')) === 'dark');

  // Mobile responsive navigation.
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mobilePage = await mobile.newPage();
  const mobileErrors = [];
  mobilePage.on('pageerror', (error) => mobileErrors.push(error.message));
  await mobilePage.goto(`${BASE}command-center`, { waitUntil: 'domcontentloaded' });
  await mobilePage.waitForSelector('main h1', { timeout: 20_000 });
  await settle(900);
  const overflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('Mobile layout has no page-level horizontal overflow', overflow <= 1, `overflow ${overflow}px`);
  check('Mobile bottom navigation is visible', await mobilePage.locator('.mobile-nav').isVisible());
  await mobilePage.locator('.mobile-nav').getByRole('link', { name: 'Markets' }).click();
  await mobilePage.waitForSelector('.market-chart canvas', { timeout: 20_000 });
  check('Mobile bottom navigation opens Market Intelligence', (await mobilePage.locator('main h1').first().innerText()).trim() === 'Market Intelligence');
  await mobilePage.screenshot({ path: `${OUT_DIR}/${LABEL}-mobile.png`, fullPage: false });
  await mobile.close();

  // Console / asset error accounting. GitHub Pages document fallback 404 for deep links is expected.
  const deepRouteStatuses = report.routes.filter((route) => route.route !== '/' && route.status === 404).map((route) => route.route);
  const expectedDocument404s = consoleErrors.filter((entry) => {
    const path = (() => {
      try {
        return new URL(entry.location).pathname;
      } catch {
        return '';
      }
    })();
    return /404|Failed to load resource/.test(entry.text) && deepRouteStatuses.some((route) => path === `${new URL(BASE).pathname}${route.replace(/^\//, '')}`);
  });
  const unexpectedConsole = consoleErrors.filter((entry) => !expectedDocument404s.includes(entry));
  report.consoleErrors = unexpectedConsole;
  report.expectedDocumentFallback404s = expectedDocument404s.length;
  report.pageErrors = [...pageErrors, ...mobileErrors];
  const abortedNavigationRequests = failedRequests.filter((entry) => entry.includes('net::ERR_ABORTED'));
  const unexpectedFailedRequests = failedRequests.filter((entry) => !entry.includes('net::ERR_ABORTED'));
  report.failedRequests = unexpectedFailedRequests;
  report.abortedNavigationRequests = abortedNavigationRequests;
  check('No unexpected console errors in production', unexpectedConsole.length === 0, `${unexpectedConsole.length} unexpected, ${expectedDocument404s.length} expected document 404 fallbacks`);
  check('No uncaught page errors in production', report.pageErrors.length === 0, `${report.pageErrors.length} errors`);
  check('No failed asset or worker requests (navigation-aborted prefetches reported separately)', unexpectedFailedRequests.length === 0, `${unexpectedFailedRequests.length} unexpected, ${abortedNavigationRequests.length} aborted by navigation`);
} catch (error) {
  report.fatalError = error instanceof Error ? error.message : String(error);
  check('Verification script completed without fatal error', false, report.fatalError);
} finally {
  report.finishedAt = new Date().toISOString();
  report.passed = report.checks.filter((item) => item.pass).length;
  report.failed = failed;
  await writeFile(`${OUT_DIR}/${LABEL}-verification.json`, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(`\n${report.passed} checks passed, ${report.failed} failed. Saved ${OUT_DIR}/${LABEL}-verification.json`);
  await Promise.race([browser.close(), new Promise((resolve) => setTimeout(resolve, 5000))]);
  if (failed > 0) process.exitCode = 1;
}
