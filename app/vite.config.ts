/// <reference types="vitest/config" />
/* Two flavours from one code base, chosen by the build mode:
 *   campaign    served by the Pi, with login, sync and campaigns (phase 2 on)
 *   quickbuild  GitHub Pages, local warbands only
 * Each builds into dist/<flavour>/ with its own manifest name. */
import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

import { newestFirst, parseEntry } from './src/changelog/parse.ts';

type Flavour = 'campaign' | 'quickbuild';

const NAMES: Record<Flavour, { name: string; short: string }> = {
  campaign: { name: 'Mordheim Campaign', short: 'Campaign' },
  quickbuild: { name: 'Mordheim Quick Build', short: 'Quick Build' },
};

/* Strict, and only in production: the dev server injects inline scripts. */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

export default defineConfig(({ mode, command }) => {
  const flavour: Flavour = mode === 'quickbuild' ? 'quickbuild' : 'campaign';
  const names = NAMES[flavour];
  return {
    base: process.env.APP_BASE ?? '/',
    define: { __APP_VERSION__: JSON.stringify(process.env.APP_VERSION ?? 'dev') },
    plugins: [
      react(),
      babel({ presets: [reactCompilerPreset()] }),
      {
        name: 'mordheim-html',
        transformIndexHtml: (html: string) =>
          html
            .replace('%APP_NAME%', names.name)
            .replace(
              '<!--CSP-->',
              command === 'build' ? `<meta http-equiv="Content-Security-Policy" content="${CSP}">` : '',
            )
            // the campaign app is for its players: no search engine lists it (Rob, 26.10.2026); the Quick Build stays findable
            .replace('<!--ROBOTS-->', flavour === 'campaign' ? '<meta name="robots" content="noindex, nofollow">' : ''),
        generateBundle() {
          if (flavour === 'campaign')
            this.emitFile({ type: 'asset', fileName: 'robots.txt', source: 'User-agent: *\nDisallow: /\n' });
        },
      },
      {
        /* The changelog of this build (wish #154), for the update notice of the version before it: not in the precache
           (`json` is not in the globs below), so it is read from the network and is the new version's, not the cached one's. */
        name: 'mordheim-changelog',
        generateBundle() {
          const dir = new URL('../changelog/', import.meta.url);
          const entries = readdirSync(dir)
            .filter((f) => f.endsWith('.md'))
            .map((f) => parseEntry(f.replace(/\.md$/, ''), readFileSync(new URL(f, dir), 'utf8')));
          this.emitFile({ type: 'asset', fileName: 'changelog.json', source: JSON.stringify(newestFirst(entries)) });
        },
      },
      VitePWA({
        registerType: 'prompt',
        injectRegister: null,
        includeAssets: ['icon.svg'],
        manifest: {
          name: names.name,
          short_name: names.short,
          description:
            flavour === 'quickbuild'
              ? 'Build and keep Mordheim warbands on this device.'
              : 'Warbands, battles and the story of a Mordheim campaign.',
          lang: 'en',
          display: 'standalone',
          start_url: '.',
          scope: '.',
          theme_color: '#14110f',
          background_color: '#14110f',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // everything the app needs offline; fonts only in the Latin subsets
          // the roster sheet's template too, so a sheet can be made offline
          globPatterns: ['**/*.{js,css,html,svg,png,pdf}', '**/*-latin-*.woff2'],
          // the warband crests (100 pictures, ~1.8 MB) are cached when first seen, not all at the install.
          // Cache first: when the pictures of existing names change, the cache needs a new name
          globIgnores: ['crests/**'],
          runtimeCaching: [
            {
              urlPattern: ({ url }: { url: URL }) => /\/crests\/[a-z0-9-]+\.png$/.test(url.pathname),
              handler: 'CacheFirst',
              options: { cacheName: 'crests-2', expiration: { maxEntries: 120 } },
            },
          ],
          navigateFallback: 'index.html',
          // the API is never the app: a picture opened in its own tab is the picture
          navigateFallbackDenylist: [/\/api\//],
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    build: {
      outDir: `dist/${flavour}`,
      emptyOutDir: true,
      target: 'es2022',
    },
    // the campaign app talks to the server: `npm run dev -w server`-style, on port 3000
    server: {
      fs: { allow: ['..'] },
      ...(flavour === 'campaign' ? { proxy: { '/api': 'http://127.0.0.1:3000' } } : {}),
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: ['src/test/setup.ts'],
      // the contrast test reads the design tokens
      css: { include: [/tokens\.css/] },
      // a screen test types, saves and reads back; on a CI runner busy with the other files the five-second default has
      // failed first-of-a-file tests that take well under a second here (story, campaign)
      testTimeout: 20_000,
    },
  };
});
