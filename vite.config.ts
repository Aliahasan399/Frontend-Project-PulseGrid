import { copyFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const GITHUB_PAGES_BASE = '/Frontend-Project-PulseGrid/';

/**
 * Production-only release plugin. GitHub Pages cannot send custom HTTP headers,
 * so the CSP is embedded as a meta policy and an SPA 404 fallback is emitted.
 */
function releasePagesPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'pulsegrid-release-pages',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const policy = [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "font-src 'self' data:",
          "connect-src 'self' ws: wss:",
          "worker-src 'self' blob:",
          "manifest-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'none'",
        ].join('; ');
        return html.replace(
          '<meta charset="UTF-8" />',
          `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
        );
      },
    },
    closeBundle() {
      copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, '404.html'));
      writeFileSync(resolve(outDir, '.nojekyll'), '', 'utf8');
    },
  };
}

export default defineConfig(() => {
  const base = process.env.PULSEGRID_BASE ?? (process.env.GITHUB_ACTIONS === 'true' ? GITHUB_PAGES_BASE : '/');
  return {
    base,
    plugins: [react(), releasePagesPlugin()],
    server: {
      port: 5173,
      strictPort: true,
    },
    preview: {
      port: 4173,
      strictPort: true,
    },
    worker: {
      format: 'es' as const,
    },
    build: {
      target: 'es2022',
      cssCodeSplit: true,
      chunkSizeWarningLimit: 900,
    },
  };
});
