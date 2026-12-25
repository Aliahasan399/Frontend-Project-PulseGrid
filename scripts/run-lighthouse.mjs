import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';

const URL = 'http://localhost:5173';
let server = null;

async function wait(url, attempts = 40) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      // not ready
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

const serverAlreadyRunning = await wait(URL, 2);
if (!serverAlreadyRunning) {
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5173', '--strictPort'], { stdio: 'ignore', windowsHide: true });
  if (!(await wait(URL))) throw new Error('Vite dev server did not start');
}

const routes = [
  ['command-center', 'Command Center (cold load, synthetic stream paused)'],
  ['markets', 'Market Intelligence (stream paused)'],
  ['stream', 'Stream Explorer (stream paused)'],
  ['performance', 'Performance Laboratory (stream paused)'],
];
const modes = process.env.LH_MODES ? process.env.LH_MODES.split(',') : ['mobile', 'desktop'];

for (const [route, label] of routes) {
  for (const mode of modes) {
    const out = `docs/evidence/lighthouse/${route}-${mode}.json`;
    if (mode === 'desktop') {
      // Desktop preset uses no network/CPU throttling in Lighthouse; stream stays disabled for a cold-load score.
    }
    const args = [
      `${URL}/${route}?audit=1`,
      '--output=json',
      `--output-path=${out}`,
      '--only-categories=performance,accessibility,best-practices,seo',
      '--chrome-flags=--headless=new --no-sandbox --disable-gpu',
      '--quiet',
      '--max-wait-for-load=60000',
    ];
    if (mode === 'desktop') args.push('--preset=desktop');
    else args.push('--form-factor=mobile');
    const started = Date.now();
    // Run from the project directory so lighthouse resolves the locally installed package.
    const child = spawn('lighthouse', args, { shell: true, stdio: 'pipe' });
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    const code = await new Promise((resolve) => child.on('close', resolve));
    console.log(`${route} ${mode} exit=${code} time=${Math.round((Date.now() - started) / 1000)}s ${code !== 0 ? stderr.split('\n').slice(-2).join(' ') : ''}`);
  }
}

if (server) server.kill();
