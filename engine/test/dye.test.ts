import { existsSync } from 'node:fs';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME, chromeArgs } from '../../scripts/local';
import { PROBE } from '../src/generated/probe';
import { dyeForNight, labelCode, labelFaults, lookAtNight } from '../src/dyes';
import type { PageLike } from '../src/port';
import type { Dyed, LabelNow, LabelWords, NightReading, PhotoReading } from '../src/probe/contract';

const PHOTO = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='390' height='200'%3E%3Crect width='390' height='200' fill='%23333'/%3E%3C/svg%3E";

/** A little of everything that has to be dyed: a dark bar, a card, a strong button, links, quiet words and words on a photo. */
const SHOP = `<!doctype html><html lang="en"><head><title>Home</title><meta name="viewport" content="width=device-width, initial-scale=1"><style>
body { margin: 0; font: 16px/1.6 Arial, sans-serif; color: #333; background: #fff }
header { padding: 14px; background: #17233f; color: #fff } .logo { color: #ffd9a0; font: 700 22px Georgia } main { padding: 20px }
h1 { color: #17233f; font-size: 30px; line-height: 1.2 } a { color: #1b5fd0 } .card { padding: 16px; background: #f3f0ea; border: 1px solid #ddd8cd }
.card a { color: #a3341f } .quiet { color: #767676 } .go { display: inline-block; padding: 12px 22px; background: #c2410c; color: #fff; text-decoration: none }
.photo { height: 200px; background: url("${PHOTO}") } .photo p { margin: 0; padding: 60px 20px; color: #fff }
</style></head><body><header><span class="logo">Quill &amp; Ink</span></header><main><h1>Pens, paper and time to use them</h1>
<p>We repair old fountain pens and sell new ones. Bring yours in, and we will tell you what it needs before you pay for anything.</p>
<p class="quiet">Open from Tuesday to Saturday.</p><div class="card"><p>This week: <a href="/blue">seven kinds of blue</a></p></div>
<p><a class="go" href="/book">Book a repair</a></p></main><div class="photo"><p>The workshop in winter</p></div></body></html>`;

/** Somebody began with a version for the night, and got as far as the ground. */
const HALF = SHOP.replace('</style>', '@media (prefers-color-scheme: dark) { body { background: #111 } }</style>');

describe.skipIf(!existsSync(CHROME))('the page in other colours', () => {
  let browser: Browser;
  let page: Page;
  const ask = <T>(code: string): Promise<T> => page.evaluate(`(async () => await window.__site.${code})()`) as Promise<T>;
  const scheme = (value: 'light' | 'dark'): Promise<void> => page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value }]);
  const open = async (html: string): Promise<void> => {
    await scheme('light');
    await page.setContent(html);
    await page.evaluate(PROBE);
  };
  const light = async (): Promise<number> => ask(`lightOf("data:image/jpeg;base64,${await page.screenshot({ type: 'jpeg', quality: 50, encoding: 'base64' })}")`);
  const colour = (selector: string, prop = 'color'): Promise<string> =>
    page.evaluate((s, p) => getComputedStyle(document.querySelector(s)!).getPropertyValue(p), selector, prop);

  beforeAll(async () => {
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: chromeArgs(9) });
    page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  });
  afterAll(() => browser?.close());

  it('gives a bright page a night in which every word can be read', async () => {
    await open(SHOP);
    const day = await ask<NightReading>('nightReading()');
    await scheme('dark');
    expect((await ask<NightReading>('nightReading()')).look).toBe(day.look);
    await scheme('light');
    await ask('mix("night")');
    await scheme('dark');
    const { css, lowest, weak, trouble } = await ask<Dyed>('dip()');
    expect({ weak, trouble }).toEqual({ weak: 0, trouble: '' });
    expect(lowest).toBeGreaterThanOrEqual(4.5);
    expect(css).toMatch(/^:root \{\n {2}color-scheme: light dark;\n\}\n\n@media \(prefers-color-scheme: dark\) \{/);
    const night = await ask<NightReading>('nightReading()');
    expect(await light()).toBeLessThan(0.2);
    expect(night.says).toBe('both');
    // The button keeps its strong colour, and words on a photo stay the way they were made for it.
    expect(await colour('.go', 'background-color')).toBe('rgb(194, 65, 12)');
    expect(await colour('.photo p')).toBe('rgb(255, 255, 255)');
    // By day nothing has changed.
    await scheme('light');
    expect(await colour('body', 'background-color')).toBe('rgb(255, 255, 255)');
    expect((await ask<NightReading>('nightReading()')).look).toBe(day.look);
  });

  it('takes a bright page for what it is, even when most of its words stand in a dark corner', async () => {
    const corner = Array.from({ length: 40 }, (_, i) => `<a href="/${i}">Ink number ${i}</a> `).join('');
    await open(SHOP.replace('</body>', `<footer style="height:1200px"></footer><footer style="background:#111">${corner.replaceAll('<a', '<a style="color:#eee"')}</footer></body>`));
    const night = await lookAtNight(page as unknown as PageLike, 2400);
    expect(night.state).toBe('day');
    expect(night.light).toBeGreaterThan(0.5);
    expect((await dyeForNight(page as unknown as PageLike, night, 2400))!.weak).toBe(0);
  });

  it('gives words on a picture with holes in it the ink of the night, because the ground shows through', async () => {
    const ring = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='390' height='300'%3E%3Ccircle cx='195' cy='90' r='60' fill='%23c90'/%3E%3C/svg%3E";
    await open(SHOP.replace('</main>', `<div style="position: relative; height: 300px"><img src="${ring}" alt="A ring" style="position: absolute; inset: 0"><p class="under" style="position: relative; padding-top: 240px; color: #555">The ring, made to order</p></div></main>`));
    const night = await lookAtNight(page as unknown as PageLike, 1200);
    const { css, weak } = (await dyeForNight(page as unknown as PageLike, night, 1200))!;
    expect(weak).toBe(0);
    await page.addStyleTag({ content: css });
    await scheme('dark');
    const [r] = (await colour('.under')).match(/\d+/g)!.map(Number);
    expect(r).toBeGreaterThan(200);
    // A photo without holes is as bright as before, and so are its words.
    expect(await colour('.photo p')).toBe('rgb(255, 255, 255)');
  });

  it('gives grey words on a photo a stronger grey, and leaves white ones to the shade', async () => {
    await open('<body style="background: #f1f0ec">A bright wall</body>');
    const shot = `data:image/jpeg;base64,${await page.screenshot({ type: 'jpeg', quality: 90, encoding: 'base64' })}`;
    const at = { box: { x: 0, y: 200, w: 200, h: 40 }, need: 4.5 };
    const items = JSON.stringify([{ ...at, fg: '#85827c' }, { ...at, fg: '#ffffff' }]);
    const [grey, white] = await ask<PhotoReading[]>(`contrastOnPicture(${items}, "${shot}", { x: 0, y: 0 }, 1)`);
    expect(grey!.value).toBeLessThan(4.5);
    expect(grey!.stronger).toMatch(/^#[4-7]/);
    expect(white).toMatchObject({ stronger: '' });
    expect(white!.veil).toBeGreaterThan(0.4);
  });

  it('gives no night to a page that is nearly all photo', async () => {
    await open(SHOP.replace(/height: 200px/, 'position: absolute; inset: 0; height: 1700px; background-size: cover !important'));
    const night = await lookAtNight(page as unknown as PageLike, 1700);
    expect(await dyeForNight(page as unknown as PageLike, { ...night, state: 'day' }, 1700)).toBeNull();
  });

  it('finds out that somebody stopped half way', async () => {
    await open(HALF);
    const day = await ask<NightReading>('nightReading()');
    await scheme('dark');
    const night = await ask<NightReading>('nightReading()');
    expect(night.look).not.toBe(day.look);
    expect(night.weak).toBeGreaterThan(day.weak);
    expect(night.worst.map((w) => w.text)).toContain('Pens, paper and time to use them');
    // The colours are worked out from the page by day, and have to win against the ones that are already there.
    await scheme('light');
    await ask('mix("night")');
    await scheme('dark');
    expect((await ask<Dyed>('dip()')).weak).toBe(0);
  });

  it.each(['linen', 'denim', 'velvet'])('dresses the page in %s without touching a word', async (name) => {
    await open(SHOP);
    const before = await page.evaluate(() => document.body.innerText);
    await ask(`mix("${name}")`);
    const { css, weak, trouble } = await ask<Dyed>('dip()');
    expect({ weak, trouble }).toEqual({ weak: 0, trouble: '' });
    expect(css).toContain('font-family');
    expect(await page.evaluate(() => document.body.innerText)).toBe(before);
    await ask('rinse()');
    expect(await colour('body', 'background-color')).toBe('rgb(255, 255, 255)');
  });

  it('sews a label from the words of the page', async () => {
    await open(SHOP);
    const now = await ask<LabelNow>('labelNow()');
    expect(labelFaults(now)).toEqual(['no-picture', 'no-text', 'empty-title']);
    const words = await ask<LabelWords>('labelWords()');
    expect(words.title).toBe('Quill & Ink: Pens, paper and time to use them');
    expect(words.text).toBe('We repair old fountain pens and sell new ones. Bring yours in, and we will tell you what it needs before you pay for anything.');
    const code = labelCode(words, 'https://quill.example/shop?ref=1');
    expect(code).toContain('<meta property="og:title" content="Quill &amp; Ink: Pens, paper and time to use them">');
    expect(code).toContain('<meta property="og:url" content="https://quill.example/shop">');
    expect(code).toContain('<meta property="og:image" content="https://quill.example/share.jpg">');
  });

  it('leaves a good label alone', () => {
    const good: LabelNow = { title: 'Quill & Ink, pens and paper', text: 'We repair old fountain pens and sell new ones, in a small shop by the river.', site: '', picture: 'https://quill.example/a.jpg', whole: true, size: [1200, 630], bytes: 90_000, address: 'quill.example' };
    expect(labelFaults(good)).toEqual([]);
    expect(labelFaults({ ...good, size: [300, 300] })).toEqual(['small-picture', 'cut-picture']);
    expect(labelFaults({ ...good, size: null })).toEqual(['lost-picture']);
    expect(labelFaults({ ...good, picture: '/a.jpg', whole: false })).toEqual(['short-address']);
    expect(labelFaults({ ...good, bytes: 2_400_000 })).toEqual(['heavy-picture']);
  });
});
