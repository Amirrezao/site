import { existsSync } from 'node:fs';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME, chromeArgs } from '../../scripts/local';
import { PROBE } from '../src/generated/probe';
import type { PulledThrough, WordMark } from '../src/probe/contract';

const PAGE = `<!doctype html><html lang="en"><head><title>Tea</title><meta name="viewport" content="width=device-width"><style>
body { margin: 0; font: 16px/1.6 Arial; color: #333; background: #fff } p { height: 600px } .deep { background: #111; color: #eee }
</style></head><body><h1 id="name">Tea <em>and</em> time</h1><p id="day">Open every day</p><p id="deep" class="deep">Closed at night</p><p>More tea</p></body></html>`;

describe.skipIf(!existsSync(CHROME))('marks on a living page', () => {
  let browser: Browser;
  let page: Page;
  const ask = <T>(name: string, ...args: unknown[]): Promise<T> =>
    page.evaluate((n, a) => (window as unknown as { __site: Record<string, (...list: unknown[]) => unknown> }).__site[n]!(...a), name, args) as Promise<T>;
  const threads = (): Promise<Record<string, string[]>> =>
    page.evaluate(() => Object.fromEntries([...(CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights].map(([name, ranges]) => [name, [...ranges].map(String)])));

  beforeAll(async () => {
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: chromeArgs(9) });
    page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844 });
    await page.setContent(PAGE);
    await page.evaluate(PROBE);
  });
  afterAll(() => browser?.close());

  it('lays threads under the words and leaves the page as it was', async () => {
    const before = await page.content();
    const marks: WordMark[] = [{ kind: 'found', paths: ['#name', '#day', '#deep'] }];
    const paths = await page.evaluate(() => ['#name', '#day', '#deep'].map((q) => {
      const parts: string[] = [];
      for (let el: Element | null = document.querySelector(q); el && el !== document.documentElement; el = el.parentElement) parts.unshift(`${el.tagName.toLowerCase()}:nth-child(${[...el.parentElement!.children].indexOf(el) + 1})`);
      return `html > ${parts.join(' > ')}`;
    }));
    marks[0]!.paths = paths;
    expect(await ask<number>('markWords', marks)).toBe(5);
    // Dark ground gets a lighter thread.
    expect(await threads()).toMatchObject({ 'site-found0': ['Tea', 'and', 'time', 'Open every day'], 'site-found1': ['Closed at night'] });
    expect(await page.content()).toBe(before);
    await ask('markWords', [{ kind: 'found', paths: [] }]);
    expect((await threads())['site-found0']).toEqual([]);
  });

  it('finds the place where the page catches, and who holds it', async () => {
    const smooth = await ask<PulledThrough>('pullThrough', 500);
    expect(smooth.far).toBeGreaterThan(900);
    await page.addScriptTag({ content: 'let held = false; addEventListener("scroll", () => { if (held || scrollY < 450) return; held = true; const end = performance.now() + 180; while (performance.now() < end) document.body.offsetHeight; });' });
    const { caught } = await ask<PulledThrough>('pullThrough', 900);
    const worst = caught.sort((a, b) => b.ms - a.ms)[0]!;
    expect(worst.ms).toBeGreaterThan(130);
    expect(worst.at).toBeGreaterThan(0.25);
    expect(worst.script).toBe('a script in the page');
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });
});
