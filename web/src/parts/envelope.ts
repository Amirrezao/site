/**
 * The envelope for the developer: the repairs as a file, the list as an issue, the numbers as a
 * test that fails until they are reached, and the order for a coding tool.
 */
import { isReady, measured } from '@site/engine/order';
import type { Finding, Report } from '@site/engine/types';
import config from '../../site.config.json';
import { show } from './format';
import type { Paper } from './zip';

const quote = (text: string): string => `'${text.replace(/\\/g, '\\\\').replace(/'/g, '\\\'').replace(/\s+/g, ' ').replace(/…$/, '')}'`;

function issue(report: Report): string {
  const line = (f: Finding): string => {
    const m = f.measure;
    const numbers = m ? ` (${m.label.toLowerCase()}: ${show(m.before, m.unit)}${m.after !== undefined && f.state !== 'advice' ? `, ${show(m.after, m.unit)} with the repair` : ''})` : '';
    const where = f.about?.length ? `\n  Where: ${f.about.map((t) => `“${t}”`).join(', ')}` : '';
    const code = f.fix.code && f.fix.kind !== 'css' ? `\n\n  \`\`\`html\n${f.fix.code.replace(/^/gm, '  ')}\n  \`\`\`\n` : '';
    return `- [ ] **${f.title}**${numbers}\n  ${f.fix.note}${where}${code}`;
  };
  const [ready, open] = [measured(report).filter((f) => f.state !== 'advice'), measured(report).filter((f) => f.state === 'advice')];
  return `# Repairs for ${report.host}

Reviewed on ${report.createdAt.slice(0, 10)}: ${report.url}
Score as found: ${report.score.before} of 100. With the repairs below: ${report.score.after}.

## Tried on the page and measured again

${ready.map(line).join('\n')}

## Needs a decision or words from the owner

${open.map(line).join('\n') || 'Nothing.'}
`;
}

/** One small test for every kind of problem that can be checked from outside. */
const TESTS: Record<string, (f: Finding) => string | null> = {
  contrast: (f) => (f.about?.length ? `  test('text stands out from its background', async ({ page }) => {
    for (const words of [${f.about.map(quote).join(', ')}]) {
      if (!(await page.getByText(words).count())) continue; // these words were replaced
      expect(await contrastOf(page, words), words).toBeGreaterThanOrEqual(${f.measure?.target ?? 4.5});
    }
  });` : null),
  'text-tiny': () => `  test('no text is smaller than 12 pixels', async ({ page }) => {
    expect(await smallestText(page)).toBeGreaterThanOrEqual(12);
  });`,
  'tap-small': (f) => (f.about?.length ? `  test('buttons are as tall as a fingertip', async ({ page }) => {
    for (const words of [${f.about.map(quote).join(', ')}]) {
      if (!(await page.getByText(words).count())) continue; // this button has new words
      const box = await page.getByText(words).first().boundingBox();
      expect(box?.height ?? 0, words).toBeGreaterThanOrEqual(43.5);
    }
  });` : null),
  sideways: () => `  test('the page does not slide sideways', async ({ page }) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  });`,
  'input-zoom': () => `  test('form fields do not make an iPhone zoom in', async ({ page }) => {
    const sizes = await page.locator('input:not([type="checkbox"], [type="radio"], [type="hidden"]), select, textarea').evaluateAll((all) => all.map((el) => parseFloat(getComputedStyle(el).fontSize)));
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(16);
  });`,
  'phone-plain': () => CALL,
  'phone-far': () => CALL,
  'image-alt': () => `  test('every picture has a description', async ({ page }) => {
    expect(await page.locator('img:not([alt])').count()).toBe(0);
  });`,
  'field-name': () => `  test('every field has a name', async ({ page }) => {
    const fields = await page.locator('input:not([type="hidden"], [type="submit"], [type="button"]), select, textarea').all();
    for (const field of fields) await expect(field).toHaveAccessibleName(/\\S/);
  });`,
  'html-has-lang': () => LANGUAGE(),
  'lang-wrong': () => LANGUAGE('en'),
  'no-description': () => `  test('search engines get a description', async ({ page }) => {
    const text = await page.evaluate(() => document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content ?? '');
    expect(text.length).toBeGreaterThan(40);
  });`,
  'no-local-data': () => `  test('the details of the business are there for machines', async ({ page }) => {
    const data = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(data.join(' ')).toMatch(/"telephone"/);
  });`,
  'heavy-pictures': (f) => `  test('pictures are no heavier than they need to be', async ({ page }) => {
    const pictures: Promise<number>[] = [];
    page.on('response', (answer) => {
      if (/^image\\//.test(answer.headers()['content-type'] ?? '')) pictures.push(answer.body().then((body) => body.length, () => 0));
    });
    await page.reload({ waitUntil: 'networkidle' });
    const bytes = (await Promise.all(pictures)).reduce((sum, size) => sum + size, 0);
    expect(bytes).toBeLessThan(${Math.ceil(((f.measure?.after ?? 300_000) * 1.5) / 10_000) * 10_000});
  });`,
  stretch: () => `  test('words may get a third longer', async ({ page }) => {
    expect(await tornBy(page, 0.3)).toEqual([]);
  });`,
};

const CALL = `  test('calling takes one tap', async ({ page }) => {
    const inReach = await page.locator('a[href^="tel:"]').evaluateAll((all) => all.some((el) => {
      const box = el.getBoundingClientRect();
      return el.checkVisibility() && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight + 1;
    }));
    expect(inReach).toBe(true);
  });`;

const LANGUAGE = (code = ''): string => `  test('the page says which language it is in', async ({ page }) => {
    await expect(page.locator('html')).toHaveAttribute('lang', /${code ? `^${code}` : '^[a-z]{2}'}/);
  });`;

const HELPERS: [RegExp, string][] = [
  [/contrastOf/, `/** The contrast of some words against the colour behind them, the way WCAG counts it. */
const contrastOf = (page: Page, words: string): Promise<number> => page.getByText(words).first().evaluate((el) => {
  const rgb = (color: string): number[] => (color.match(/[\\d.]+/g) ?? []).map(Number);
  const light = ([r = 0, g = 0, b = 0]: number[]): number => {
    const [x, y, z] = [r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * x! + 0.7152 * y! + 0.0722 * z!;
  };
  let behind = [255, 255, 255];
  for (let at: Element | null = el; at; at = at.parentElement) {
    const color = rgb(getComputedStyle(at).backgroundColor);
    if (color.length === 3 || (color[3] ?? 0) > 0.95) { behind = color; break; }
  }
  const [a, b] = [light(rgb(getComputedStyle(el).color)), light(behind)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
});`],
  [/smallestText/, `/** The size of the smallest text somebody can see. */
const smallestText = (page: Page): Promise<number> => page.evaluate(() => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let least = Infinity;
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    if (!el || !/\\S{2}/.test(walker.currentNode.textContent ?? '') || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(el.tagName) || !el.checkVisibility()) continue;
    least = Math.min(least, parseFloat(getComputedStyle(el).fontSize));
  }
  return least;
});`],
  [/tornBy/, `/** Makes every word longer and tells which boxes cut their words off. */
const tornBy = (page: Page, by: number): Promise<string[]> => page.evaluate((share) => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const all: Text[] = [];
  while (walker.nextNode()) all.push(walker.currentNode as Text);
  for (const node of all) node.data = node.data.replace(/\\p{L}{2,}/gu, (word) => word + word.slice(-1).repeat(Math.round(word.length * share)));
  return [...document.body.querySelectorAll('*')]
    .filter((el) => el.checkVisibility() && /hidden|clip/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 2)
    .map((el) => (el.textContent ?? '').trim().slice(0, 40));
}, by);`],
];

/** A test file that fails on the page as it was found and passes once the numbers are reached. */
export function numbersTest(report: Report): string {
  const seen = new Set<string>();
  const tests = measured(report).flatMap((f) => {
    const code = TESTS[f.rule]?.(f);
    if (!code || seen.has(code)) return [];
    seen.add(code);
    return [code];
  });
  const body = tests.join('\n\n');
  const helpers = HELPERS.filter(([used]) => used.test(body)).map(([, code]) => code);
  return `// Made from a review of ${report.host}. Every number in here was measured on the page and reached by a repair.
// Run it with: PAGE=${report.url} npx playwright test numbers.spec.ts
import { devices, expect, test${helpers.length ? ', type Page' : ''} } from '@playwright/test';

test.use({ ...devices['Pixel 7'] });

test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PAGE ?? ${quote(report.url)});
});

${helpers.join('\n\n')}${helpers.length ? '\n\n' : ''}test.describe(${quote(report.host)}, () => {
${body}
});
`;
}

/** The envelope is also a skill for coding tools, and they want its folder to be called like the skill. */
export const folderFor = (report: Report): string => `repairs-${report.host.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`.slice(0, 64).replace(/-+$/, '');

/** Instructions in the open format that most coding tools read: a name, a line that says when to use it, and the work itself. */
function skill(report: Report): string {
  const ready = measured(report).filter(isReady).length;
  return `---
name: ${folderFor(report)}
description: Brings ${ready} measured repairs into the source code of ${report.host}. Use it when somebody asks to repair, improve or check that website. The list, the CSS that worked and a test for the numbers are in this folder.
---

# Repairs for ${report.host}

The page ${report.url} was reviewed in a real browser, and the repairs in this folder were tried on it. Your job is to bring them into the source code.

1. Read \`issue.md\`. It lists every problem with the number that was measured and the number that was reached.
2. Find the source of each element. \`repairs.css\` shows what worked, but put each rule where the project keeps its styles, and change the original value when there is one. Do not paste the file at the end.
3. Save the pictures again at the size they are shown, as WebP or AVIF, and give them a width and a height.
4. Leave the points under “Needs a decision” alone, and list them as questions for the owner.
5. Run \`numbers.spec.ts\`. It fails on the page as it was found and has to pass when you are done.

Change nothing that is not on the list. Do not redesign anything. If a repair breaks something else, take it back and say so.
`;
}

/** A workflow that measures the page every Monday and says so when it has got worse. */
export const weekly = (report: Report): string => `# Save this as .github/workflows/fit.yml
name: Does the page still fit?
on:
  schedule:
    - cron: '17 6 * * 1'
  workflow_dispatch:
jobs:
  fit:
    runs-on: ubuntu-latest
    steps:
      - uses: ${config.repository}@main
        with:
          url: ${report.url}
          least: ${Math.max(50, report.score.after - 5)}
`;

const contents = (report: Report, papers: Paper[]): string => `# ${report.host}

${papers.map((p) => `- \`${p.name}\`: ${ABOUT[p.name] ?? ''}`).join('\n')}

Everything here was made from one review on ${report.createdAt.slice(0, 10)}. The page scored ${report.score.before} as it was found and ${report.score.after} with the repairs.

If a coding tool does the work, put this whole folder into \`.agents/skills\` of the project, or wherever your tool looks for skills. Then ask it to repair the page.
`;

const ABOUT: Record<string, string> = {
  'repairs.css': 'the exact CSS that was tried on the page',
  'issue.md': 'the whole list, ready to paste into an issue',
  'numbers.spec.ts': 'a Playwright test for the numbers',
  'SKILL.md': 'the order for a coding tool, in the open format that most of them read',
  'fit.yml': 'a workflow for GitHub that measures the page every Monday',
  'form.html': 'the form with words for assistants that act for a visitor, still an experiment',
  'llms.txt': 'a first version, to read through before it goes online',
  'report.json': 'the full report as data',
};

/** Everything that goes into the envelope. */
export function envelope(report: Report): Paper[] {
  const papers: Paper[] = [
    { name: 'issue.md', text: issue(report) },
    ...(report.css ? [{ name: 'repairs.css', text: `${report.css}\n` }] : []),
    { name: 'numbers.spec.ts', text: numbersTest(report) },
    { name: 'SKILL.md', text: skill(report) },
    { name: 'fit.yml', text: weekly(report) },
    ...(report.sleeve?.form ? [{ name: 'form.html', text: `${report.sleeve.form}\n` }] : []),
    ...(report.sleeve?.guide ? [{ name: 'llms.txt', text: report.sleeve.guide }] : []),
    { name: 'report.json', text: JSON.stringify(report, null, 2) },
  ];
  return [{ name: 'README.md', text: contents(report, papers) }, ...papers];
}
