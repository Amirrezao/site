/**
 * Reviews one page from the command line, with the Chrome on this computer. The report, the CSS and
 * the pictures end up in a folder. On GitHub the result is also written into the summary of the run.
 *
 *   npm run fit -- https://example.com --least 80 --folder site-review
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { review, type BrowserLike } from '@site/engine';
import type { Finding, Report } from '@site/engine/types';
import config from '../web/site.config.json';
import { envelope } from '../web/src/parts/envelope';
import { show } from '../web/src/parts/format';
import { CHROME } from './local';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { least: { type: 'string', default: '0' }, folder: { type: 'string', default: 'site-review' } },
});
const [url] = positionals;
if (!url || !/^https?:\/\//.test(url)) {
  console.error('Say which page: npm run fit -- https://example.com');
  process.exit(2);
}
const least = Number(values.least);
const folder = resolve(values.folder);

const report = await review(url, {
  launch: () => puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--hide-scrollbars'] }) as unknown as Promise<BrowserLike>,
  save: (name, bytes) => {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), bytes);
    return Promise.resolve(name);
  },
  critic: null,
  letters: `${config.address}fonts/`,
}, { id: 'fit' });

for (const { name, text } of envelope(report)) writeFileSync(join(folder, name), text);

const measured = report.findings.filter((f) => f.by === 'check');
const now = (f: Finding): string => (f.measure ? show(f.measure.before, f.measure.unit) : 'missing');
const then = (f: Finding): string => (f.state === 'advice' ? 'needs you' : f.measure?.after === undefined ? 'repaired' : show(f.measure.after, f.measure.unit));

console.log(`\n${report.host}: ${report.score.before} of 100 as it is, ${report.score.after} with the repairs\n`);
for (const f of measured) console.log(`  ${now(f).padStart(12)}  ->  ${then(f).padEnd(12)}  ${f.title}`);
console.log(`\nEverything is in ${folder}\n`);

/** The same for people who look at the run on GitHub. */
const summary = ({ host, score, css }: Report): string => `## ${host}: ${score.before} of 100

With every repair in place it would be ${score.after}. The report, the pictures and a test for the numbers are attached to this run.

| What was measured | Now | With the repair |
| --- | ---: | ---: |
${measured.map((f) => `| ${f.title.replace(/\|/g, '/')} | ${now(f)} | ${then(f)} |`).join('\n')}
${css ? `\n<details><summary>The CSS that was tried on the page</summary>\n\n\`\`\`css\n${css}\n\`\`\`\n\n</details>\n` : ''}`;

const { GITHUB_STEP_SUMMARY, GITHUB_OUTPUT } = process.env;
if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, summary(report));
if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `score=${report.score.before}\nrepaired=${report.score.after}\n`);
if (report.score.before < least) {
  console.log(GITHUB_OUTPUT ? `::error::${report.host} scored ${report.score.before}, and at least ${least} was asked for.` : `That is less than the ${least} you asked for.`);
  process.exitCode = 1;
}
