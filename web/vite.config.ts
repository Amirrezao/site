import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import config from './site.config.json' with { type: 'json' };
import samples from './src/generated/samples.json' with { type: 'json' };

/** Fills {{name}}, {{author.github}} and friends in index.html from site.config.json. */
const fromConfig: Plugin = {
  name: 'from-config',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) =>
      html.replace(/\{\{([\w.]+)\}\}/g, (_, path: string) =>
        String(path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown>)?.[key], config) ?? ''),
      ),
  },
};

const PROBE = fileURLToPath(new URL('../engine/src/generated/bookmark-probe.js', import.meta.url));
/** The licence wants this note to stay with the code, also when it is packed. */
const NOTICE = '/*! Mediabunny. Copyright (c) 2026-present, Vanilagy and contributors. MPL-2.0: https://github.com/Vanilagy/mediabunny */';

const SHOP = fileURLToPath(new URL('../samples/pages/northside', import.meta.url));
/** On its own the shop has nobody to ask, so the made-up companies stay at home. */
const alone = (html: string): string => html.replace(/^.*<script[^>]*src="http:\/\/[^"]*\.example.*\n/gm, '');
const TYPES: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

/** What the bookmark needs next to the website: the full probe as a file, and one shop full of mistakes to try it on. */
const forTheBookmark: Plugin = {
  name: 'for-the-bookmark',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'probe.js', source: readFileSync(PROBE, 'utf8') });
  },
  writeBundle({ dir }) {
    cpSync(SHOP, join(dir!, 'northside'), { recursive: true });
    writeFileSync(join(dir!, 'northside/index.html'), alone(readFileSync(join(SHOP, 'index.html'), 'utf8')));
    cpSync(join(SHOP, '../OFL.txt'), join(dir!, 'northside/OFL.txt'));
  },
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const path = decodeURIComponent((request.url ?? '').split('?')[0]!);
      if (path === '/probe.js') {
        response.setHeader('content-type', 'text/javascript');
        return void response.end(readFileSync(PROBE));
      }
      if (!path.startsWith('/northside/') || path.includes('..')) return next();
      const file = join(SHOP, path.endsWith('/') ? 'index.html' : path.slice(11));
      if (!existsSync(file) || !statSync(file).isFile()) return next();
      response.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
      response.end(extname(file) === '.html' ? alone(readFileSync(file, 'utf8')) : readFileSync(file));
    });
  },
};

const server = (process.env.VITE_SERVER ?? config.server).trim();
/** What a phone needs to know to keep the site as an app. Other apps can only share a link with it when a server is there to review it. */
const manifest = JSON.stringify({
  id: new URL(config.address).pathname,
  name: `${config.name}, ${config.tagline}`,
  short_name: config.name,
  description: 'Opens a web page on a phone, measures it, tries the repairs on the page itself and shows both versions.',
  lang: 'en',
  start_url: './',
  scope: './',
  display: 'standalone',
  launch_handler: { client_mode: 'navigate-existing' },
  background_color: '#ffd21f',
  theme_color: '#ffd21f',
  categories: ['utilities', 'productivity'],
  icons: [
    { src: './icons/192.png', sizes: '192x192', type: 'image/png' },
    { src: './icons/512.png', sizes: '512x512', type: 'image/png' },
    { src: './icons/round.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
  screenshots: [
    { src: './icons/phone.webp', sizes: '780x1688', type: 'image/webp', form_factor: 'narrow', label: 'A shop on a cloth, waiting to be broken and repaired' },
    { src: './icons/laptop.webp', sizes: '1280x800', type: 'image/webp', form_factor: 'wide', label: 'A report with the page before and after' },
  ],
  shortcuts: samples.map(({ id, name }) => ({ name, url: `./#sample-${id}` })),
  ...(server ? { share_target: { action: './', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } } } : {}),
}, null, 2);

/** Too much to keep on every phone. It is fetched when somebody makes a film. */
const HEAVY = 160_000;

const asAnApp: Plugin = {
  name: 'as-an-app',
  configureServer(dev) {
    dev.middlewares.use('/app.webmanifest', (_, response) => {
      response.setHeader('content-type', 'application/manifest+json');
      response.end(manifest);
    });
  },
  generateBundle(_, bundle) {
    this.emitFile({ type: 'asset', fileName: 'app.webmanifest', source: manifest });
    const parts = Object.values(bundle);
    const files = parts.filter((part) => /^assets\/.*\.(js|css)$/.test(part.fileName) && (part.type === 'chunk' ? part.code : part.source).length < HEAVY).map((part) => `./${part.fileName}`);
    const version = createHash('sha256').update(parts.map((part) => part.fileName).sort().join()).update(readFileSync(new URL('index.html', import.meta.url))).digest('hex').slice(0, 10);
    const helper = bundle['offline.js'];
    if (helper?.type !== 'chunk') throw new Error('The offline helper is missing.');
    helper.code = helper.code.replaceAll('__VERSION__', JSON.stringify(`site-${version}`))
      .replaceAll('__FILES__', JSON.stringify(['./', './app.webmanifest', './icon.svg', './fonts/archivo.woff2', './fonts/atkinson.woff2', ...files]));
  },
};

export default defineConfig({
  // Relative paths, so the same build works on GitHub Pages and anywhere else.
  base: './',
  plugins: [fromConfig, forTheBookmark, asAnApp],
  build: {
    target: 'es2022',
    assetsInlineLimit: 2048,
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { index: fileURLToPath(new URL('index.html', import.meta.url)), fit: fileURLToPath(new URL('src/fit/bookmark.ts', import.meta.url)), offline: fileURLToPath(new URL('src/offline.ts', import.meta.url)) },
      // The address of fit.js is written into people's bookmarks, so it may never change. The offline helper has to stay in one place too.
      output: {
        entryFileNames: (chunk) => (chunk.name === 'fit' || chunk.name === 'offline' ? `${chunk.name}.js` : 'assets/[name]-[hash].js'),
        postBanner: (chunk) => (chunk.moduleIds.some((id) => id.includes('mediabunny')) ? NOTICE : ''),
      },
    },
  },
});
