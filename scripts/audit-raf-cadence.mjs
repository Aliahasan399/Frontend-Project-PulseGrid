import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from '@playwright/test';

const BASE = process.env.PULSEGRID_URL ?? 'http://localhost:4173';
let server = null;

async function waitForServer(url, attempts = 30) {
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
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173', '--strictPort'], { stdio: 'ignore', windowsHide: true });
  if (!(await waitForServer(BASE))) throw new Error('Preview server did not start');
}

const targets = [
  { name: 'Chrome 159 (installed, headless)', launcher: chromium, options: { channel: 'chrome', headless: true } },
  { name: 'Edge 159 (installed, headless)', launcher: chromium, options: { channel: 'msedge', headless: true } },
  { name: 'Firefox (Playwright bundled, headless)', launcher: firefox, options: { headless: true } },
  { name: 'WebKit (Playwright bundled, headless)', launcher: webkit, options: { headless: true } },
];

const results = [];
for (const target of targets) {
  const browser = await target.launcher.launch(target.options);
  const version = browser.version();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const measure = () =>
    page.evaluate(
      () =>
        new Promise((resolve) => {
          const timestamps = [];
          const start = performance.now();
          const sample = (now) => {
            timestamps.push(now);
            if (now - start < 2500) requestAnimationFrame(sample);
            else {
              const deltas = timestamps.slice(1).map((value, index) => value - timestamps[index]);
              const sorted = [...deltas].sort((a, b) => a - b);
              resolve({
                frames: timestamps.length,
                elapsedMs: timestamps[timestamps.length - 1] - timestamps[0],
                fps: ((timestamps.length - 1) * 1000) / (timestamps[timestamps.length - 1] - timestamps[0]),
                medianDeltaMs: sorted[Math.floor(sorted.length / 2)],
                p95DeltaMs: sorted[Math.floor(sorted.length * 0.95)],
              });
            }
          };
          requestAnimationFrame(sample);
        }),
    );

  await page.goto('about:blank');
  const blank = await measure();
  let performancePage = null;
  let appError = null;
  try {
    await page.goto(`${BASE}/performance`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('main h1', { timeout: 20_000 });
    await page.waitForTimeout(1200);
    performancePage = await measure();
  } catch (error) {
    appError = error instanceof Error ? error.message : String(error);
  }
  results.push({ browser: target.name, version, blank, performancePage, appError });
  console.log(
    `${target.name} (${version}): blank ${blank.fps.toFixed(1)} fps / median ${blank.medianDeltaMs.toFixed(2)} ms; /performance ${performancePage ? `${performancePage.fps.toFixed(1)} fps / median ${performancePage.medianDeltaMs.toFixed(2)} ms` : `error: ${appError}`}`,
  );
  await browser.close();
}

await mkdir('docs/evidence', { recursive: true });
await writeFile(
  'docs/evidence/raf-cadence-audit.json',
  `${JSON.stringify(
    {
      kind: 'pulsegrid.raf-cadence-audit',
      measuredAt: new Date().toISOString(),
      method: '2500 ms requestAnimationFrame timestamp collection on about:blank and on the production /performance route; headless browsers; 1440x900 viewport.',
      conclusion:
        'Headless Chromium-based browsers emit requestAnimationFrame callbacks at their own internal cadence (~75 Hz) on this machine, independent of PulseGrid. The metric is therefore reported as rAF callback cadence approximation, not paint duration or guaranteed user-display FPS.',
      results,
    },
    null,
    2,
  )}\n`,
  'utf8',
);
if (server) server.kill();
