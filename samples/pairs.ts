/**
 * The pictures for the game on the start page. Each pair shows the same piece of a sample page.
 * All repairs are in place on both sides, except for one, so there is exactly one thing to find.
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser } from 'puppeteer-core';
import type { Box, Report } from '@site/engine';

interface Plan {
  id: string;
  /** The repairs that are missing on one side. The first one is what the pair is about. */
  without: [string, ...string[]];
  /** What the pin points at, and how much of the page to show above it. */
  at: string;
  lead: number;
  /** Styles for both sides, where a repair comes in one parcel with something else. */
  both?: string;
}

/** Every piece has the same size, in the pixels of a phone. */
const [WIDTH, HEIGHT] = [390, 236];

const PLANS: Record<string, Plan[]> = {
  lupo: [
    { id: 'pale', without: ['contrast'], at: '.menu', lead: 40 },
    { id: 'lines', without: ['lines-tight', 'text-small'], at: '.text', lead: 66, both: '.text { font-size: 16px }' },
  ],
  northside: [{ id: 'button', without: ['tap-small', 'eye-1'], at: '.cta', lead: 160 }],
  fern: [
    { id: 'link', without: ['link-in-text'], at: '#about a', lead: 130 },
    { id: 'seam', without: ['seam'], at: '.cards > article:nth-of-type(2)', lead: 96 },
  ],
};

/** All repairs that are plain CSS, without the ones that are missing. */
const sheet = (report: Report, missing: string[] = []): string =>
  report.findings.filter((f) => f.fix.kind === 'css' && f.state !== 'advice' && !missing.includes(f.id)).map((f) => f.fix.code ?? '').join('\n');

export async function pairs(browser: Browser, shops: { host: string; report: Report }[], out: string): Promise<object[]> {
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const list: object[] = [];
  for (const { host, report } of shops) {
    for (const plan of PLANS[report.id] ?? []) {
      const sides: Record<string, Box> = {};
      for (const [side, css] of [['before', sheet(report, plan.without)], ['after', sheet(report)]] as const) {
        const page = await browser.newPage();
        await page.setViewport({ width: WIDTH, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
        await page.goto(`http://${host}/`, { waitUntil: 'networkidle0' });
        await page.addStyleTag({ content: `${css}\n${plan.both ?? ''}` });
        const box: Box = await page.evaluate((selector) => {
          const { x, y, width: w, height: h } = document.querySelector(selector)!.getBoundingClientRect();
          return { x, y, w, h };
        }, plan.at);
        const top = Math.max(0, box.y - plan.lead);
        sides[side] = { x: box.x / WIDTH, y: (box.y - top) / HEIGHT, w: box.w / WIDTH, h: box.h / HEIGHT };
        await writeFile(join(out, `${plan.id}-${side}.webp`), await page.screenshot({ type: 'webp', quality: 74, clip: { x: 0, y: top, width: WIDTH, height: HEIGHT }, captureBeyondViewport: true }));
        await page.close();
      }
      const finding = report.findings.find((f) => f.id === plan.without[0])!;
      const round = (v: number): number => Math.round(v * 1000) / 1000;
      const tidy = (b: Box): number[] => [b.x, b.y, b.w, b.h].map(round);
      list.push({ id: plan.id, measure: finding.measure, before: tidy(sides.before!), after: tidy(sides.after!) });
    }
  }
  return list;
}
