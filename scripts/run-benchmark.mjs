import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus, platform, release, totalmem } from 'node:os';
import { chromium } from '@playwright/test';

const BASE = process.env.PULSEGRID_URL ?? 'http://localhost:4173';
const OUT_DIR = process.env.BENCHMARK_OUT ?? 'docs';
let server = null;

async function waitForServer(url, attempts = 40) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      // Server not ready yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

async function ensureServer() {
  try {
    const response = await fetch(BASE);
    if (response.ok) return;
  } catch {
    // Start a local preview below.
  }
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173', '--strictPort'], {
    stdio: 'ignore',
    windowsHide: true,
  });
  const ready = await waitForServer(BASE);
  if (!ready) throw new Error('Preview server did not start on port 4173');
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function toCsv(headers, rows) {
  return [headers.map(csvCell).join(','), ...rows.map((row) => row.map(csvCell).join(','))].join('\r\n') + '\r\n';
}

async function readRuns(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('pulsegrid-local', 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const transaction = database.transaction('kv', 'readonly');
          const get = transaction.objectStore('kv').get('pulsegrid.benchmarks.v1');
          get.onerror = () => reject(get.error);
          get.onsuccess = () => resolve(get.result ?? []);
        };
      }),
  );
}

await ensureServer();
await mkdir(OUT_DIR, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-precise-memory-info'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.message));

await page.goto(`${BASE}/performance`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('main h1');

const fieldSelect = (labelText) => page.locator('label.field').filter({ hasText: labelText }).locator('select');

async function waitForRun(previousCount) {
  const rows = page.locator('.lab-history-table tbody tr');
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const count = await rows.count();
    if (count > previousCount && (await page.getByText('Completed', { exact: true }).count()) > 0) return;
    if ((await page.getByText('Error', { exact: true }).count()) > 0) throw new Error('Benchmark UI reported an error state');
    await page.waitForTimeout(200);
  }
  throw new Error(`Timed out waiting for benchmark run to complete (history count ${previousCount})`);
}

async function runOptimized(rate, durationSec, publicationMs = 100, queueCapacity = 16384) {
  const before = await page.locator('.lab-history-table tbody tr').count();
  await page.getByRole('button', { name: 'Optimized worker', exact: true }).click();
  await fieldSelect('Requested event rate').selectOption(String(rate));
  await fieldSelect('Stress-test duration').selectOption(String(durationSec));
  await fieldSelect('Aggregate publication interval').selectOption(String(publicationMs));
  await fieldSelect('Bounded inbox capacity').selectOption(String(queueCapacity));
  await page.locator('.lab-config').getByRole('button', { name: 'Start optimized run' }).click();
  await waitForRun(before);
  const runs = await readRuns(page);
  return runs[0];
}

async function runNaive(rate, durationSec, publicationMs = 100, queueCapacity = 16384) {
  const before = await page.locator('.lab-history-table tbody tr').count();
  await page.getByRole('button', { name: 'Naive main thread', exact: true }).click();
  await fieldSelect('Requested event rate').selectOption(String(rate));
  await fieldSelect('Stress-test duration').selectOption(String(durationSec));
  await fieldSelect('Aggregate publication interval').selectOption(String(publicationMs));
  await fieldSelect('Bounded inbox capacity').selectOption(String(queueCapacity));
  await page.locator('.lab-config').getByRole('button', { name: 'Start naive run' }).click();
  await waitForRun(before);
  const runs = await readRuns(page);
  return runs[0];
}

const measured = [];
const plan = [
  ['optimized', 1_000, 5],
  ['optimized', 10_000, 5],
  ['optimized', 50_000, 5],
  ['optimized', 100_000, 5],
  ['optimized', 100_000, 10],
  ['naive', 1_000, 5],
  ['naive', 2_000, 5],
];

for (const [mode, rate, duration] of plan) {
  const label = `${mode} ${rate.toLocaleString('en-US')}/s × ${duration}s`;
  process.stdout.write(`Running ${label} ... `);
  const run = mode === 'optimized' ? await runOptimized(rate, duration) : await runNaive(rate, duration);
  measured.push(run);
  console.log(
    `requested ${run.requestedRate}/s → generated ${run.generatedRate}/s, processed ${run.processedRate}/s, p95 ${run.p95ProcessingUs.toFixed(2)} µs, display ${run.avgPublicationToHandlerMs.toFixed(2)} ms, fps ${run.avgFps}, dropped ${run.droppedEvents}`,
  );
  await page.waitForTimeout(300);
}

const browserVersion = browser.version();
const environment = {
  browser: `Chrome ${browserVersion} (headless via Playwright channel chrome)`,
  userAgent: await page.evaluate(() => navigator.userAgent),
  os: `${platform()} ${release()}`,
  cpu: cpus()[0]?.model ?? 'unknown',
  logicalCpus: cpus().length,
  totalMemoryGb: Math.round((totalmem() / 1024 / 1024 / 1024) * 10) / 10,
  measuredAt: new Date().toISOString(),
  appUrl: BASE,
  notes: [
    'Headless Chrome was used for repeatable measurement; headful rendering may differ.',
    'The live Command Center worker was running in the background during these runs.',
    'Requested rates are generator targets; measured rates and dropped counts are reported as recorded.',
    'Event-to-display is labelled publish->handler latency: worker snapshot publication epoch to main-thread message handler; excludes rendering and paint.',
    'Frame cadence is a requestAnimationFrame callback count; headless Chromium emits at its own ~75 Hz cadence independent of app load (see raf-cadence-audit.json).',
  ],
};

const document = { kind: 'pulsegrid.benchmarks', environment, runs: measured };
await writeFile(`${OUT_DIR}/benchmark-results.json`, `${JSON.stringify(document, null, 2)}\n`, 'utf8');

const headers = [
  'mode',
  'requested_rate',
  'duration_sec',
  'generated_rate',
  'received_rate',
  'processed_rate',
  'aggregated_rate',
  'generated_events',
  'processed_events',
  'dropped_events',
  'coalesced_events',
  'avg_processing_us',
  'p50_processing_us',
  'p95_processing_us',
  'p99_processing_us',
  'avg_publish_to_handler_ms',
  'p95_publish_to_handler_ms',
  'avg_fps',
  'min_fps',
  'long_tasks',
  'long_task_ms',
  'memory_start_mb',
  'memory_end_mb',
  'memory_delta_mb',
  'buffer_peak_utilization',
  'publication_ms',
  'queue_capacity',
];
const rows = measured.map((run) => [
  run.mode,
  run.requestedRate,
  run.durationSec,
  run.generatedRate,
  run.receivedRate,
  run.processedRate,
  run.aggregatedRate,
  run.generatedEvents,
  run.processedEvents,
  run.droppedEvents,
  run.coalescedEvents,
  run.avgProcessingUs,
  run.p50ProcessingUs,
  run.p95ProcessingUs,
  run.p99ProcessingUs,
  run.avgPublicationToHandlerMs,
  run.p95PublicationToHandlerMs,
  run.avgFps,
  run.minFps,
  run.longTasks,
  run.longTaskMs,
  run.memoryStartMb,
  run.memoryEndMb,
  run.memoryDeltaMb,
  run.bufferPeakUtilization,
  run.publicationMs,
  run.queueCapacity,
]);
await writeFile(`${OUT_DIR}/benchmark-results.csv`, toCsv(headers, rows), 'utf8');
await writeFile(
  `${OUT_DIR}/benchmark-environment.json`,
  `${JSON.stringify({ ...environment, pageErrors }, null, 2)}\n`,
  'utf8',
);
console.log(`Saved ${measured.length} measured runs to docs/benchmark-results.json and .csv`);
if (pageErrors.length > 0) {
  console.error('Page errors during benchmark:', pageErrors);
  process.exitCode = 1;
}

await browser.close();
if (server) server.kill();
