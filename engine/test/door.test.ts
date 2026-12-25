import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHROME, chromeArgs, serve } from '../../scripts/local';
import { review, type BrowserLike, type Report } from '../src/index';

/**
 * A tea shop that lives in a folder of its website. Its colours glide, its bag stands above everything else,
 * and it asks for light or dark once, while somebody comes in.
 */
const shop = (style: string, ask: string): string => `<!doctype html><html lang="en"><head><title>Tide Tea | Tea from the coast</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="Four teas from four gardens by the sea, packed by hand on Monday and sent on Tuesday.">
<script>${ask}</script><style>
:root { --ground: #f7f5ef; --ink: #1c1a16; --soft: #5d584e; --card: #fff }
body { margin: 0; font: 17px/1.6 Arial, sans-serif; color: var(--ink); background: var(--ground); transition: background-color 0.6s, color 0.6s }
h1, h2, p, a, strong, .card { transition: background-color 0.6s, color 0.6s, border-color 0.6s }
.skip { position: absolute; left: -9999px; top: 10px } header { display: flex; justify-content: space-between; align-items: center; padding: 14px 20px }
main { padding: 20px } h1 { font-size: 34px; line-height: 1.2 } .quiet { color: var(--soft) } .card { margin: 0 0 16px; padding: 18px; background: var(--card); border: 1px solid #ddd6c6 }
.go { display: inline-block; padding: 14px 24px; border: 0; background: var(--ink); color: var(--ground); font: 700 17px Arial; text-decoration: none }
${style}</style></head><body><a class="skip" href="#main">Skip to the content</a><header><strong>Tide Tea</strong><button class="go">Bag 0</button></header>
<main id="main"><h1>Tea that grew by the sea</h1><p>Four gardens, four teas. We pack them by hand on Monday, and on Wednesday they are in your kitchen.</p>
<p><a class="go" href="#teas">See the teas</a></p><p class="quiet">Free delivery from 40 pounds, and samples in every parcel.</p>
<div class="card"><h2>Morning fog</h2><p>Light and a little salty, for the first hour of the day.</p></div><div class="card"><h2>Low tide</h2><p>Dark and round, for the days on which it never stops raining.</p></div></main></body></html>`;

const AT_THE_DOOR = "if (matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.classList.add('dark');";
const DARK = 'html.dark { --ground: #14130f; --ink: #f1ede2; --soft: #b9b2a2; --card: #211f19 }\n.dark .card { border-color: #3a362c }\n';

describe.skipIf(!existsSync(CHROME))('a page that looks at the light once, while it opens', () => {
  let folder = '';
  let [port, close] = [0, (): void => undefined];
  const reports: Record<string, Report> = {};
  const saved = new Set<string>();

  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'site-'));
    await mkdir(join(folder, 'tea'));
    const pages = {
      bright: shop('', ''),
      door: shop(DARK, AT_THE_DOOR),
      pale: shop(`${DARK}.dark .quiet { color: #4b473d }\n`, AT_THE_DOOR),
    };
    ({ port, close } = await serve(() => folder));
    for (const [name, page] of Object.entries(pages)) {
      await writeFile(join(folder, 'tea', 'index.html'), page);
      reports[name] = await review('http://www.coast.example/tea/', {
        launch: () => puppeteer.launch({ executablePath: CHROME, headless: true, args: chromeArgs(port) }) as unknown as Promise<BrowserLike>,
        save: (file) => {
          saved.add(`${name}/${file}`);
          return Promise.resolve(file);
        },
      }, { id: 'test' });
    }
  });
  afterAll(async () => {
    close();
    await rm(folder, { recursive: true, force: true });
  });

  it('waits for no colour that is still on its way', () => {
    const { night } = reports.bright!;
    expect(night!.state).toBe('day');
    expect(night!.after.weak).toBe(0);
    expect(night!.after.lowest).toBeGreaterThanOrEqual(4.5);
    // Nothing has to be said twice or louder, because every line works the first time.
    expect(night!.css.match(/!important/g) ?? []).toEqual([]);
    expect(night!.css.split('\n').length).toBeLessThan(60);
  });

  it('comes back after dark before it says that a page stays bright', () => {
    const { night, good, steps } = reports.door!;
    expect(night!.state).toBe('own');
    expect(night!.before.weak).toBe(0);
    expect(night!.css).toBe('');
    expect(good.join(' ')).toContain('version for the night');
    expect(steps.map((s) => s.text).join(' ')).not.toContain('stays as bright');
  });

  it('repairs the night of such a page, and only the night', () => {
    const { night } = reports.pale!;
    expect(night!.state).toBe('own');
    expect(night!.before.weak).toBe(1);
    expect(night!.worst!.text).toContain('Free delivery');
    expect(night!.after.weak).toBe(0);
    expect(night!.css).toMatch(/^html\.dark \{/);
    expect(night!.css).toContain('color-scheme: dark;');
    expect(saved.has('pale/night-after.webp')).toBe(true);
  });

  it('says where the page lives, and not only on which website', () => {
    expect(reports.door!.host).toBe('coast.example/tea');
    expect(reports.door!.steps[0]!.text).toContain('coast.example/tea');
  });

  it('takes the main button for what people can do, and not the bag above it', () => {
    expect(reports.door!.assistant!.before.facts.find((f) => f.label === 'What to press')!.text).toBe('See the teas');
  });

  it('turns the page round together with the link that waits next to it', () => {
    expect(reports.door!.stretch!.before.turned).toBeLessThan(4);
  });
});
