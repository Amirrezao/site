/**
 * Reviews the made-up shops with the real engine in a local Chrome and saves the reports
 * the web app shows as samples. Run it with: npm run samples
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import puppeteer from 'puppeteer-core';
import { lookBack, review, type BrowserLike, type Host, type Report } from '@site/engine';
import { CHROME, chromeArgs, serve } from '../scripts/local';
import { known, outside } from './company';
import { critics } from './critics';
import { pairs } from './pairs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '../web/public/samples');
const shops = [
  { id: 'lupo', host: 'trattoria-lupo.example', name: 'Trattoria Lupo', trade: 'A restaurant' },
  { id: 'fern', host: 'fern-and-fold.example', name: 'Fern & Fold', trade: 'A flower shop' },
  { id: 'northside', host: 'northside-cycles.example', name: 'Northside Cycles', trade: 'A bike workshop' },
];
/** The numbers that say the most at a glance, one for each part of the page. */
const TELLING = [['contrast-photo', 'contrast'], ['slow-main'], ['sideways', 'tap-small']];

/** The workshop once more, after its owner has repaired most of it and added a mistake of his own. */
const LATER = { id: 'northside-later', of: 'northside', host: 'later.northside-cycles.example' };
/** The restaurant the way it was before phones had real browsers. */
const EARLIER = { folder: 'lupo-2014', of: 'lupo', host: 'in-2014.trattoria-lupo.example', date: '2014-06-12' };

const { port, close } = await serve((host) => {
  const folder = shops.find((s) => s.host === host)?.id ?? [[LATER.host, LATER.id], [EARLIER.host, EARLIER.folder]].find(([name]) => name === host)?.[1];
  return host === 'letters.example' ? join(here, '../web/public/fonts') : folder && join(here, 'pages', folder);
}, outside);
const launch = () => puppeteer.launch({ executablePath: CHROME, headless: true, args: chromeArgs(port) });

/** The same picture, no wider than this. */
const smaller = (bytes: Uint8Array, width: number): Promise<Buffer> => top(bytes, width, 0);

/** Cuts the top off a screenshot. The start page only shows that part, so nobody has to download the rest. */
async function top(bytes: Uint8Array, width: number, height: number): Promise<Buffer> {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const small = await page.evaluate(async (source, w, h) => {
      const image = await createImageBitmap(await (await fetch(source)).blob());
      const canvas = new OffscreenCanvas(w, h || Math.round((image.height * w) / image.width));
      const pen = canvas.getContext('2d')!;
      pen.imageSmoothingQuality = 'high';
      pen.drawImage(image, 0, 0, w, (image.height * w) / image.width);
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.76 });
      return new Promise<string>((done) => {
        const reader = new FileReader();
        reader.onload = () => done(String(reader.result).split(',')[1]!);
        reader.readAsDataURL(blob);
      });
    }, `data:application/octet-stream;base64,${Buffer.from(bytes).toString('base64')}`, width, height);
    return Buffer.from(small, 'base64');
  } finally {
    await browser.close();
  }
}

/** The film shows the page itself, so the pictures and letters of the made-up shop come along, no larger than a phone needs them. */
async function packFilm(id: string, host: string, folder: string): Promise<void> {
  const file = join(out, id, 'film.gz');
  const text = gunzipSync(await readFile(file)).toString().replaceAll(`http://${host}/`, 'http://sample.page/');
  const files = new Set([...text.matchAll(/http:\/\/sample\.page\/((?:img|files)\/[\w./-]+)/g)].map((m) => m[1]!));
  for (const name of files) {
    const bytes = await readFile(join(here, 'pages', folder, name)).catch(() => null);
    if (!bytes) continue;
    const target = join(out, id, 'page', name);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, /\.(jpg|png|webp)$/.test(extname(name)) ? await smaller(bytes, 760) : bytes);
  }
  await writeFile(file, gzipSync(text, { level: 9 }));
}

const hostFor = (id: string): Host => ({
  launch: () => launch() as unknown as Promise<BrowserLike>,
  save: async (name, _type, bytes) => {
    await writeFile(join(out, id, name), bytes);
    return `samples/${id}/${name}`;
  },
  critic: critics[id] ?? null,
  letters: 'http://letters.example/',
});

const fresh = async (id: string): Promise<void> => {
  await rm(join(out, id), { recursive: true, force: true });
  await mkdir(join(out, id), { recursive: true });
};

const keep = async (report: Report): Promise<void> => {
  report.sample = true;
  report.model = null;
  await writeFile(join(out, report.id, 'report.json'), JSON.stringify(report));
  console.log(`${report.id}: ${report.score.before} -> ${report.score.after}, ${report.findings.length} findings, ${(report.tookMs / 1000).toFixed(1)} s`);
};

const only = process.argv[2];
const index: object[] = [];
const made: { host: string; report: Report }[] = [];
for (const shop of shops) {
  if (only && shop.id !== only) continue;
  await fresh(shop.id);
  const report = await review(`http://${shop.host}/`, hostFor(shop.id), { id: shop.id, oldPhone: true, known });
  if (shop.id === EARLIER.of) report.earlier = await lookBack(`http://${EARLIER.host}/`, hostFor(shop.id), { date: EARLIER.date, source: '' });
  await packFilm(shop.id, shop.host, shop.id);
  await keep(report);
  made.push({ host: shop.host, report });
  if (shop.id === LATER.of) {
    await fresh(LATER.id);
    const later = await review(`http://${LATER.host}/`, hostFor(LATER.id), { id: LATER.id, oldPhone: true, previous: report, known });
    await packFilm(LATER.id, LATER.host, LATER.id);
    later.host = report.host;
    later.url = report.url;
    await keep(later);
  }
  for (const when of ['before', 'after'] as const) {
    const whole = await readFile(join(out, shop.id, `phone-${when}.webp`));
    await writeFile(join(out, shop.id, `small-${when}.webp`), await top(whole, 390, 850));
  }
  index.push({
    id: shop.id,
    name: shop.name,
    trade: shop.trade,
    ...(shop.id === LATER.of ? { later: LATER.id } : {}),
    summary: report.summary,
    score: { before: report.score.before, after: report.score.after },
    found: report.findings.length,
    repaired: report.findings.filter((f) => f.state !== 'advice').length,
    telling: TELLING.map((ids) => ids.map((id) => report.findings.find((f) => f.id === id && f.measure?.after !== undefined)).find(Boolean))
      .filter((f) => f)
      .map((f) => ({ id: f!.id, measure: f!.measure, mark: f!.marks[0] })),
  });
}
if (!only) {
  const generated = join(here, '../web/src/generated');
  await mkdir(generated, { recursive: true });
  await writeFile(join(generated, 'samples.json'), `${JSON.stringify(index, null, 2)}\n`);
  const browser = await launch();
  await writeFile(join(generated, 'pairs.json'), `${JSON.stringify(await pairs(browser, made, join(here, '../web/public/game')), null, 2)}\n`);
  await browser.close();
}
close();
