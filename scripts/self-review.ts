/**
 * The website has to pass its own review. This opens the built page in a local Chrome, runs the
 * same agent on it, and stops the release when it finds anything that would bother a visitor.
 * Run it with: npm run build && npm run self
 */
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { review, type BrowserLike } from '@site/engine';
import { CHROME, chromeArgs, serve } from './local';

const dist = fileURLToPath(new URL('../web/dist', import.meta.url));
const { port, close } = await serve(() => dist);

const report = await review('http://site.example/', {
  launch: () => puppeteer.launch({ executablePath: CHROME, headless: true, args: chromeArgs(port) }) as unknown as Promise<BrowserLike>,
  save: (name) => Promise.resolve(name),
  critic: null,
}, { id: 'self' });
close();

const { main, bytes, requests, shift } = report.speed.before;
console.log(`Score ${report.score.before} of 100`);
console.log(`First screen after ${main.toFixed(1)} s on 4G, ${Math.round(bytes / 1000)} KB, ${requests} requests, layout shift ${shift.toFixed(3)}`);
for (const f of report.findings) {
  const value = f.measure ? `${f.measure.label}: ${f.measure.before}, goal ${f.measure.target}` : '';
  console.log(`${f.weight > 1 ? 'FAIL' : 'note'}  ${f.title}. ${value}`);
}
if (report.findings.some((f) => f.weight > 1)) process.exitCode = 1;
