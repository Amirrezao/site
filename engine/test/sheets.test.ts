import { existsSync } from 'node:fs';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME, chromeArgs } from '../../scripts/local';
import { dyeForNight, lookAtNight } from '../src/dyes';
import { PROBE } from '../src/generated/probe';
import { onlyPale, readPhotoWords, shadePhotos } from '../src/photos';
import type { PageLike } from '../src/port';
import type { Change, NightReading, RawIssue } from '../src/probe/contract';

const PHOTO = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='390' height='260'%3E%3Crect width='390' height='260' fill='%23b9c4cc'/%3E%3C/svg%3E";

/** The way website builders paint: every section has an empty box in it that fills it, and the words lie on top. */
const BUILT = `<!doctype html><html lang="en"><head><title>Harbour Physio, Bristol</title><meta name="viewport" content="width=device-width, initial-scale=1"><style>
body { margin: 0; font: 16px/1.6 Arial, sans-serif; color: #222; background: #fff } section, header { position: relative } .on { position: relative; padding: 40px 20px }
.bg, .bg i { position: absolute; inset: 0 } .dark .on { color: #fff } .dark .bg { background: #14283c } .soft .bg { background: #f4efe6 }
.bars { width: 44px; height: 30px; padding: 5px 9px; border: 0; background: none } .bars span { display: block; height: 2px; margin: 4px 0; background: #222 }
.slope { isolation: isolate; color: #fff } .slope::before { content: ""; position: absolute; inset: 0; background: #0b3c5d; transform: skewY(-2deg); z-index: -1 }
.fill { position: relative; display: inline-block; padding: 14px 24px; color: #1f5f8b; border: 2px solid; z-index: 0 } .fill::before { content: ""; position: absolute; inset: 0; background: #1f5f8b; transform: scaleX(0); z-index: -1 }
.mail { color: #222 } h2 { margin: 0 0 8px }
</style></head><body>
<header><div class="bg" style="background: #fff"></div><div class="on"><button class="bars" aria-label="Menu"><span></span><span></span><span></span></button></div></header>
<section class="dark"><div class="bg"></div><div class="on"><h2 id="dark">Prices</h2><p>First visit, 60 minutes: £65. Every other visit, 40 minutes: £48.</p></div></section>
<section class="soft"><div class="bg"></div><div class="on"><h2>How it works</h2><p id="pale" style="color: #b3aca0">We listen, we test, and we tell you what we would do.</p><a class="fill" href="/book">Book a visit</a>
<a class="mail" href="mailto:a@b.example" aria-label="Mail"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#222"><path d="M3 6l9 7 9-7"/></svg></a></div></section>
<section class="slope"><div class="on"><h2 id="slope">Two rooms by the water</h2><p>The bus stops in front of the door.</p></div></section>
</body></html>`;

describe.skipIf(!existsSync(CHROME))('a page made with a website builder', () => {
  let browser: Browser;
  let page: Page;
  const like = (): PageLike => page as unknown as PageLike;
  const ask = <T>(code: string): Promise<T> => page.evaluate(`(async () => await window.__site.${code})()`) as Promise<T>;
  const open = async (html: string): Promise<void> => {
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
    await page.setContent(html);
    await page.evaluate(PROBE);
  };
  const colour = (selector: string, prop = 'color'): Promise<string> =>
    page.evaluate((s, p) => getComputedStyle(document.querySelector(s)!).getPropertyValue(p), selector, prop);
  const words = (issue: RawIssue | null | undefined): string[] => (issue?.nodes ?? []).map((n) => n.text);

  beforeAll(async () => {
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: chromeArgs(9) });
    page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  });
  afterAll(() => browser?.close());

  it('changes the words of a button, and never the icon beside them', async () => {
    await open(`<!doctype html><title>Lupo</title><style>.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0) } a, button { padding: 10px 16px; border: 1px solid; background: #fff }</style>
      <button id="menu"><span class="sr">Open Menu</span><i style="display: block; width: 30px; height: 2px; background: #000"></i></button>
      <a id="go" href="/book"><span>Click here</span> <svg width="12" height="12"><path d="M0 6h12" stroke="#000"/></svg></a>`);
    const { items } = await ask<{ items: { path: string; selector: string; text: string; look: string }[] }>('outline(20)');
    const [menu, go] = ['Open Menu', 'Click here'].map((t) => items.find((i) => i.text === t)!);
    expect(menu!.look).toMatch(/^an icon/);
    expect(go!.look).toMatch(/^16px/);
    const change = (at: { path: string; selector: string }, value: string): Change => ({ kind: 'text', rule: 'words', path: at.path, selector: at.selector, value });
    await ask(`apply(${JSON.stringify([change(menu!, 'See the menu'), change(go!, 'Book a table')])})`);
    const now = await page.evaluate(() => ['menu', 'go'].map((id) => document.getElementById(id)!).map((el) => [el.textContent!.trim(), el.querySelectorAll('i, svg').length]));
    expect(now).toEqual([['Open Menu', 1], ['Book a table', 1]]);
  });

  it('waits in front of pictures that are fetched once somebody stops there', async () => {
    const row = '<div style="height: 900px"></div><img data-src width="350" height="233" alt="Dish">';
    await open(`<!doctype html><title>Menu</title><style>html { scroll-behavior: smooth }</style><header style="position: fixed; top: 0; height: 40px">Lupo</header><h1>Menu</h1>${row.repeat(4)}<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-src width="350" height="233" alt="Chef"><script>
      let timer;
      const load = () => { for (const i of document.querySelectorAll('img[data-src]')) { const b = i.getBoundingClientRect(); if (b.top < innerHeight && b.bottom > 0) { i.removeAttribute('data-src'); i.src = ${JSON.stringify(PHOTO)} } } };
      // A bar that glides after the scrolling, the way some builders do it.
      let bar = 0, goal = 0;
      const glide = () => { bar += Math.sign(goal - bar) * Math.min(20, Math.abs(goal - bar)); document.querySelector('header').style.top = bar + 'px'; if (bar !== goal) setTimeout(glide, 16) };
      addEventListener('scroll', () => { goal = scrollY ? 300 : 0; glide() });
      addEventListener('scroll', () => { clearTimeout(timer); timer = setTimeout(load, 150) });
    </script>`);
    // The way home is as short as the way down, also where a page scrolls softly.
    expect(await page.evaluate(`window.__site.wake(3500).then(() => [scrollY, document.querySelector('header').getBoundingClientRect().top])`)).toEqual([0, 0]);
    const shown = await page.evaluate(() => [...document.images].map((i) => i.naturalWidth > 1));
    // The ones below the part that is looked at are left alone.
    expect(shown.slice(0, 3)).toEqual([true, true, true]);
  });

  it('sees the empty box behind the words, and leaves white words on a dark one alone', async () => {
    await open(BUILT);
    const pale = await ask<RawIssue | null>('stillPale()');
    expect(words(pale)).toEqual(['We listen, we test, and we tell you what we would do.']);
    expect(pale!.nodes[0]!.data).toMatchObject({ bg: '#f4efe6' });
    // The repair makes the words stronger, and not the box they stand on.
    const changes = await ask<Change[]>(`planFixes([${JSON.stringify(pale)}])`);
    expect(changes).toHaveLength(1);
    expect(Object.keys((changes[0] as Extract<Change, { kind: 'css' }>).decls)).toEqual(['color']);
  });

  it('gives it a night in which every word, every line and every icon can be seen', async () => {
    await open(BUILT);
    const night = await lookAtNight(like(), 1200);
    expect(night.state).toBe('day');
    const { css, weak } = (await dyeForNight(like(), night, 1200))!;
    expect(weak).toBe(0);
    await page.addStyleTag({ content: css });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    expect((await ask<NightReading>('nightReading()')).weak).toBe(0);
    const brightness = async (selector: string, prop?: string): Promise<number> => Number((await colour(selector, prop)).match(/\d+/)![0]);
    expect(await brightness('.soft .bg', 'background-color')).toBeLessThan(60);
    for (const selector of ['#dark', '#slope', '#pale']) expect(await brightness(selector), selector).toBeGreaterThan(150);
    expect(await brightness('.bars span', 'background-color')).toBeGreaterThan(150);
    expect(await brightness('.mail path', 'stroke')).toBeGreaterThan(150);
  });

  it('lets the screen decide when the styles say something else', async () => {
    // The colour behind these words comes from a shadow, and no style of an element tells that.
    await open('<body style="margin: 0"><p id="lit" style="margin: 0; padding: 30px; color: #fff; box-shadow: inset 0 0 0 200px #123">White on a dark shadow</p><p id="faint" style="padding: 30px; color: #ddd">Grey on white</p></body>');
    const pale = await ask<RawIssue>('stillPale()');
    expect(words(pale)).toEqual(['White on a dark shadow', 'Grey on white']);
    expect(words(await onlyPale(like(), pale, 800))).toEqual(['Grey on white']);
  });

  it('gives all words on one photo the same ink when the photo gets a shade', async () => {
    await open(`<body style="margin: 0"><div style="padding: 60px 20px; background: url(&quot;${PHOTO}&quot;)"><h2><span id="black" style="color: #000">Bread worth</span> <span id="white" style="color: #fff">getting up for</span></h2><p id="more" style="color: #fff">Baked in Leeds since 1998</p></div></body>`);
    const found = await readPhotoWords(like(), 800);
    expect(found.filter((w) => w.value < w.need).map((w) => w.text)).toEqual(['getting up for', 'Baked in Leeds since 1998']);
    const css = (await shadePhotos(like(), found)).filter((c) => c.kind === 'css');
    expect(css.map((c) => c.decls.color).filter(Boolean)).toEqual(['#ffffff']);
    expect(css.some((c) => c.decls['background-image']?.includes('rgb(0 0 0'))).toBe(true);
  });

  it('knows that a header without a colour stands on whatever lies below it', async () => {
    const page_ = (first: string): string => `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin: 0; background: #fff; color: #222">
<nav style="position: absolute; inset: 0 0 auto; padding: 16px 20px; z-index: 9"><b id="brand" style="color: #fff">Low Tide</b><i id="bar" style="float: right; width: 26px; height: 3px; background: #fff"></i></nav>
<section style="padding: 120px 20px; color: #fff; ${first}"><h1>Stand up on day one</h1></section>
<svg id="slope" viewBox="0 0 390 40" style="display: block; width: 100%; margin-top: -40px; position: relative"><polygon points="0 40 390 0 390 40" fill="#fff"/></svg><p style="padding: 20px">Small groups and warm wetsuits.</p></body></html>`;
    for (const [first, day, night] of [['background: #0b3c5d', true, 60], [`background: url(&quot;${PHOTO.replace('b9c4cc', '444444')}&quot;) center / cover`, true, 255]] as const) {
      await open(page_(first));
      expect(await ask('stillPale()')).toBeNull();
      expect((await ask<{ path: string }[]>('wordsOnPictures(9, 900)')).length > 0).toBe(first.includes('url(') && day);
      await ask('mix("night", "", true)');
      await ask('dip()');
      const lit = async (selector: string, prop?: string): Promise<number> => Number((await colour(selector, prop)).match(/\d+/)![0]);
      expect(await lit('#brand')).toBeGreaterThan(200);
      expect(await lit('#bar', 'background-color')).toBeGreaterThan(200);
      expect(await lit('section', 'background-color')).toBeLessThan(night);
      // The slope is the edge of the section below, so it takes on the same colour.
      expect(await colour('#slope polygon', 'fill')).toBe(await colour('body', 'background-color'));
    }
  });

  it('does not take a bar that floats in front of the words for their ground', async () => {
    await open(`<body style="margin: 0; background: #1d2126; color: #9aa3ab"><p id="under" style="margin: 0; padding: 0 20px; height: 844px; line-height: 844px">First visit, 65</p>
<div style="position: fixed; inset: 397px 0 auto; padding: 14px; background: #c74106; color: #fff; z-index: 9">Call us</div><i style="position: fixed; top: 390px; left: 0; width: 200px; height: 60px; background: #fff; z-index: 8"></i></body>`);
    expect(await ask('stillPale()')).toBeNull();
    await ask('mix("night", "", true)');
    expect((await ask<{ weak: number }>('dip()')).weak).toBe(0);
  });

  it('gets heard on a page that shouts', async () => {
    await open(`<!doctype html><html lang="en"><head><style>body { background: #fff } .foot .list .item .link:not(:hover) { color: #aeb6bf !important }</style></head>
<body><footer class="foot"><ul class="list"><li class="item"><a class="link" id="terms" href="/terms">Terms</a></li><li class="item"><a class="link" href="/faq">Questions</a></li></ul></footer></body></html>`);
    const pale = await ask<RawIssue>('stillPale()');
    expect(pale.nodes).toHaveLength(2);
    const changes = await ask<Change[]>(`planFixes([${JSON.stringify(pale)}])`);
    expect(await ask<string>(`apply(${JSON.stringify(changes)})`)).toContain('!important');
    expect(await ask('stillPale()')).toBeNull();
    await ask('mix("linen")');
    expect((await ask<{ weak: number }>('dip()')).weak).toBe(0);
  });

  it('keeps the three lines of a menu button below each other when the button grows', async () => {
    await open(BUILT);
    const [change] = await ask<Change[]>('planFixes([{ rule: "tap-small", nodes: [{ path: "html>body:nth-child(2)>header:nth-child(1)>div:nth-child(2)>button:nth-child(1)", box: { x: 0, y: 0, w: 44, h: 30 }, text: "" }] }])');
    await ask(`apply(${JSON.stringify([change])})`);
    const tops = await page.evaluate(() => [...document.querySelectorAll('.bars span')].map((s) => s.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(3);
    expect(await page.evaluate(() => document.querySelector('.bars')!.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  });

  it('gives a picture with a width in percent its shape, and not a number that would change the page', async () => {
    await open(`<body style="margin: 0; padding: 0 20px"><img src="${PHOTO}" width="100%" alt="The shop"><img id="plain" src="${PHOTO}" alt="The oven"></body>`);
    const changes = await ask<Change[]>('sizePictures()');
    expect(changes.filter((c) => c.kind === 'attr').map((c) => [c.name, c.value])).toEqual([['width', '390'], ['height', '260']]);
    expect(changes.find((c) => c.kind === 'css' && 'aspect-ratio' in c.decls)).toMatchObject({ decls: { 'aspect-ratio': '390 / 260', height: 'auto' } });
  });
});
