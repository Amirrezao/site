import { existsSync } from 'node:fs';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME, chromeArgs } from '../../scripts/local';
import { PROBE } from '../src/generated/probe';
import { labelCode, labelFaults } from '../src/dyes';
import type { Dyed, LabelNow, LabelWords, NightReading } from '../src/probe/contract';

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
    expect(night.dark).toBeGreaterThan(0.6);
    expect(night.says).toBe('both');
    // The button keeps its strong colour, and words on a photo stay the way they were made for it.
    expect(await colour('.go', 'background-color')).toBe('rgb(194, 65, 12)');
    expect(await colour('.photo p')).toBe('rgb(255, 255, 255)');
    // By day nothing has changed.
    await scheme('light');
    expect(await colour('body', 'background-color')).toBe('rgb(255, 255, 255)');
    expect((await ask<NightReading>('nightReading()')).look).toBe(day.look);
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
