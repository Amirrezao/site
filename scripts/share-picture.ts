/**
 * Takes the picture people see when they share the link: the first page, halfway through a repair.
 * After that it makes the icons for the app on the phone, and the two pictures that are shown when somebody installs it.
 * Run it with: npm run build && npm run share
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { CHROME, serve } from './local';

const dist = fileURLToPath(new URL('../web/dist', import.meta.url));
const picture = fileURLToPath(new URL('../web/public/share.jpg', import.meta.url));
if (!existsSync(dist)) throw new Error('Build the website first: npm run build');

const { port, close } = await serve(() => dist);
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--no-proxy-server', '--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle0' });
await page.addStyleTag({
  content: `
    .top { position: absolute; z-index: 2; inset: 92px auto auto 0; padding: 0 60px; background: none; }
    .label { font-size: 2.25rem; padding: 10px 28px 12px; }
    .brand-what { font-size: 1.75rem; }
    .top-nav, .lead, #ask, .hero ~ *, .foot, .prop-tape { display: none !important; }
    .play { visibility: hidden; }
    .hero { grid-template-columns: 60px minmax(0, 1fr) 500px 40px; height: 630px; overflow: hidden; }
    .hero-words { grid-column: 2; padding: 196px 0 0; }
    .hero h1 { font-size: 92px; }
    .hero-table { grid-column: 3; display: block; margin: 68px 0 0 24px; --wide: 420px; }
  `,
});
/** Breaks one part and waits until it is in the state we want to see. */
const wait = (state: string, at: number) =>
  page.waitForFunction((s, i) => document.querySelectorAll<HTMLElement>('.breaker')[i]!.dataset.state === s, { polling: 40 }, state, at);
const flip = (at: number) => page.evaluate((i) => document.querySelectorAll<HTMLInputElement>('.breaker input')[i]!.click(), at);
await page.waitForSelector('.cloth.is-open');
await flip(0);
await wait('mended', 0);
await new Promise((done) => setTimeout(done, 1200));
await flip(1);
await page.waitForSelector('.stuck .reading');
await new Promise((done) => setTimeout(done, 200));
await page.screenshot({ path: picture as `${string}.jpg`, type: 'jpeg', quality: 86 });

// ---- the app ----
const icons = fileURLToPath(new URL('../web/public/icons/', import.meta.url));
mkdirSync(icons, { recursive: true });
const icon = readFileSync(new URL('../web/public/icon.svg', import.meta.url), 'utf8');
/** Phones cut their own shape out of this one, so the ground runs to the edges and the pin stays in the middle. */
const [, pin] = /(<path d="M33[^]*)<\/svg>/.exec(icon)!;
const round = icon.replace(' rx="15"', '').replace(pin!, `<g transform="translate(5.5 6.5) scale(.82)">${pin}</g>`);
const draw = async (svg: string, size: number, name: string): Promise<void> => {
  const sheet = await browser.newPage();
  await sheet.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  await sheet.setContent(`<style>body { margin: 0 } svg { display: block; width: 100vw; height: 100vh }</style>${svg}`);
  await sheet.screenshot({ path: `${icons}${name}.png`, omitBackground: true });
  await sheet.close();
};
await draw(icon, 192, '192');
await draw(icon, 512, '512');
await draw(icon.replace(' rx="15"', ''), 180, '180');
await draw(round, 512, 'round');
const show = async (address: string, name: string, width: number, height: number, deviceScaleFactor: number): Promise<void> => {
  const screen = await browser.newPage();
  await screen.setViewport({ width, height, deviceScaleFactor, isMobile: width < 600, hasTouch: width < 600 });
  await screen.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await screen.goto(`http://127.0.0.1:${port}/${address}`, { waitUntil: 'networkidle0' });
  await new Promise((done) => setTimeout(done, 1500));
  await screen.screenshot({ path: `${icons}${name}.webp`, type: 'webp', quality: 80 });
  await screen.close();
};
await show('', 'phone', 390, 844, 2);
await show('#sample-lupo', 'laptop', 1280, 800, 1);
await browser.close();
close();
console.log('Saved web/public/share.jpg and web/public/icons');
