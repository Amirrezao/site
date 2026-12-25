/**
 * The light half of the probe, for the first page. It measures and repairs with the same code
 * as the full one, on a small shop that visitors are allowed to break.
 */
import { contrast, hex, parseColor } from './color';
import type { Change, LiveProbe, LiveReading, LiveRule, RawIssue } from './contract';
import { backdrop, boxOf, find, forget, isPainted, isSeen, looksLikeButton, pathOf, textElements, words } from './dom';
import { apply, planFixes } from './fixes';
import { images, shrink } from './pictures';
import { barWords, planBar, waysToCall } from './reach';

/** Heavier than this is far more than a picture on a phone needs. */
const HEAVY = 400_000;

/** What WCAG asks for normal text. Here the headline has to reach it too, although large letters may have less. */
const CLEAR = 4.5;

const node = (el: Element, value: number, data?: Record<string, string | number>) => ({
  path: pathOf(el), box: boxOf(el), text: words(el).slice(0, 60), value: Math.round(value * 100) / 100, ...(data ? { data } : {}),
});

/** The words with the least contrast on the page. */
function pale() {
  return textElements()
    .filter((el) => !looksLikeButton(el) && !isPainted(el) && !backdrop(el).picture)
    .map((el) => {
      const style = getComputedStyle(el);
      const behind = backdrop(el).color;
      const ink = parseColor(style.color);
      return node(el, contrast(ink, behind), { fg: hex(ink), bg: hex(behind), need: CLEAR });
    })
    .sort((a, b) => a.value - b.value);
}

const buttons = () =>
  [...document.querySelectorAll('a[href], button')].filter((el) => looksLikeButton(el) && isSeen(el)).map((el) => node(el, boxOf(el).h));

/** What a screen reader has to work with, in the order browsers look for it. */
function nameOf(el: HTMLInputElement): string {
  return (el.getAttribute('aria-label') ?? [...(el.labels ?? [])].map(words).join(' ') ?? '').trim();
}

const fields = () => [...document.querySelectorAll('input')].filter(isSeen);

const weigh = async (source: string): Promise<number> => (await (await fetch(source, { cache: 'force-cache' })).blob()).size;

async function heaviest() {
  const all = await Promise.all(images().map(async (image) => ({ image, bytes: await weigh(image.src).catch(() => 0) })));
  return all.sort((a, b) => b.bytes - a.bytes)[0];
}

/** The shop lies in a frame, so its first screen is the height of that frame. */
const nearest = () => waysToCall(document.documentElement.clientHeight)[0]!;

async function read(rule: LiveRule): Promise<LiveReading> {
  if (rule === 'phone-far') {
    const way = nearest();
    return { path: pathOf(way.el), box: boxOf(way.el), value: way.screens, name: way.text, taps: way.link ? 1 : 0 };
  }
  if (rule === 'contrast') return pale()[0]!;
  if (rule === 'tap-small') return buttons().sort((a, b) => a.value - b.value)[0]!;
  if (rule === 'label') {
    const field = fields().sort((a, b) => nameOf(a).length - nameOf(b).length)[0]!;
    const name = nameOf(field);
    return { path: pathOf(field), box: boxOf(field), value: name ? 1 : 0, name };
  }
  const { image, bytes } = (await heaviest())!;
  return { path: image.path, box: boxOf(find(image.path)!), value: bytes };
}

async function look(rule: LiveRule): Promise<RawIssue | null> {
  if (rule === 'contrast') {
    const nodes = pale().filter((n) => n.value < Number(n.data!.need));
    return nodes.length ? { rule, nodes } : null;
  }
  if (rule === 'tap-small') {
    const nodes = buttons().filter((n) => n.value < 40);
    return nodes.length ? { rule, nodes } : null;
  }
  const now = await read(rule);
  const wrong = rule === 'label' ? now.value === 0 : rule === 'phone-far' ? now.value > 0.3 || !now.taps : now.value > HEAVY;
  return wrong ? { rule, nodes: [{ path: now.path, box: now.box, text: '', value: now.value }] } : null;
}

async function plan(issue: RawIssue): Promise<Change[]> {
  if (issue.rule === 'phone-far') {
    const { text, tel } = nearest();
    const bar = planBar([{ rule: issue.rule, text: `${barWords('en')[0]} ${text}`, href: `tel:${tel}` }]);
    return bar ? [bar] : [];
  }
  if (issue.rule !== 'heavy-pictures') {
    // A thin button nearly always has small letters too, and both come from the same mistake.
    const small = issue.rule === 'tap-small'
      ? issue.nodes.filter((n) => parseFloat(getComputedStyle(find(n.path)!).fontSize) < 14)
      : [];
    return planFixes(small.length ? [issue, { rule: 'text-tiny', nodes: small }] : [issue]);
  }
  const changes: Change[] = [];
  for (const { path } of issue.nodes) {
    const image = images().find((i) => i.path === path);
    const lighter = image && await shrink(image.src, image.shown);
    if (lighter) {
      changes.push({
        kind: 'attr', rule: issue.rule, path, selector: '', name: 'src', value: `data:${lighter.type};base64,${lighter.data}`,
      });
    }
  }
  return changes;
}

/** Visitors change this page all the time, so every question looks at it with fresh eyes. */
const fresh = <A extends unknown[], R>(answer: (...args: A) => R) => (...args: A): R => {
  forget();
  return answer(...args);
};

const live: LiveProbe = { read: fresh(read), find: fresh(look), plan: fresh(plan), apply: fresh((changes) => apply(changes)) };

declare global {
  interface Window {
    __live: LiveProbe;
  }
}

window.__live = live;
