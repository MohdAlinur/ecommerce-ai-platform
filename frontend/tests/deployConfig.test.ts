import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FRONTEND_ROOT = resolve(import.meta.dirname, '..');

test('vercel.json configures SPA fallback, immutable asset caching, and security headers', () => {
  const raw = readFileSync(resolve(FRONTEND_ROOT, 'vercel.json'), 'utf8');
  const config = JSON.parse(raw) as {
    rewrites?: Array<{ source: string; destination: string }>;
    headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
  };

  assert.ok(Array.isArray(config.rewrites), 'vercel.json must define rewrites');
  const spaFallback = config.rewrites.find((r) => r.destination === '/index.html');
  assert.ok(spaFallback, 'vercel.json must include an SPA rewrite to /index.html');

  assert.ok(Array.isArray(config.headers), 'vercel.json must define headers');
  const assetHeader = config.headers.find((h) => h.source.includes('/assets/'));
  const fontHeader = config.headers.find((h) => h.source.includes('/fonts/'));
  assert.ok(assetHeader, 'vercel.json must cache hashed /assets/* immutably');
  assert.ok(fontHeader, 'vercel.json must cache /fonts/* immutably');
  assert.ok(
    assetHeader.headers.some((h) => h.key.toLowerCase() === 'cache-control' && h.value.includes('immutable')),
    '/assets/* Cache-Control must include immutable',
  );
  assert.ok(
    fontHeader.headers.some((h) => h.key.toLowerCase() === 'cache-control' && h.value.includes('immutable')),
    '/fonts/* Cache-Control must include immutable',
  );
});

test('index.html preloads self-hosted Archivo font and declares SEO/theme metadata', () => {
  const html = readFileSync(resolve(FRONTEND_ROOT, 'index.html'), 'utf8');
  assert.match(html, /<link[^>]*rel="preload"[^>]*href="\/fonts\/archivo-latin\.woff2"[^>]*as="font"/);
  assert.match(html, /<meta[^>]*name="description"[^>]*content="[^"]{20,}"/);
  assert.match(html, /<meta[^>]*name="theme-color"/);
});

test('App.tsx lazy-loads secondary routes to keep initial landing bundle small', () => {
  const appSource = readFileSync(resolve(FRONTEND_ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appSource, /lazy\s*\(/, 'App.tsx must use React.lazy for secondary routes');
  assert.match(appSource, /<Suspense\b/, 'App.tsx must wrap lazy routes in Suspense');
  for (const page of ['ProductDetail', 'AdminDashboard', 'CustomerDashboard', 'AuthPage', 'CarePage']) {
    assert.match(
      appSource,
      new RegExp(`import\\(['"]\\.\\/pages\\/${page}['"]\\)`),
      `${page} must be dynamically imported via React.lazy`,
    );
  }
});
