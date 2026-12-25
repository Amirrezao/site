/**
 * The page without its looks: what a screen reader says, and what an assistant that only reads
 * text gets to work with. Both live from the same words, so both views come from one list.
 */
import type { AssistantFact, AssistantLine, AssistantView } from '../types';
import { facts, type FactName } from './business';
import { boxOf, isSeen, ownText, pageUrl, short, words } from './dom';

const LIMIT = 90;

/** The name browsers hand to a screen reader, in the order they look for it. */
export function nameOf(el: Element): string {
  const by = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
  const pictures = [...el.querySelectorAll('img[alt], svg[aria-label], svg title')]
    .map((p) => p.getAttribute('alt') ?? p.getAttribute('aria-label') ?? p.textContent ?? '').join(' ');
  const label = el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement
    ? [...(el.labels ?? [])].map(words).join(' ')
    : '';
  const text = el.matches('input[type="submit"], input[type="button"]') ? (el as HTMLInputElement).value : el.matches('input, select, textarea') ? '' : words(el);
  return [by, el.getAttribute('aria-label') ?? '', label, el instanceof HTMLImageElement ? el.alt : '', text, pictures, el.getAttribute('title') ?? '']
    .map((s) => s.replace(/\s+/g, ' ').trim()).find(Boolean) ?? '';
}

const hiddenFromReaders = (el: Element): boolean => el.closest('[aria-hidden="true"], [role="presentation"], [role="none"]') !== null;

function lineFor(el: Element): Omit<AssistantLine, 'box'> | null {
  const tag = el.tagName;
  if (/^H[1-6]$/.test(tag)) return { kind: 'heading', level: Number(tag[1]), text: words(el) };
  if (el.matches('a[href], [role="link"]')) return { kind: 'link', text: nameOf(el) };
  if (el.matches('button, [role="button"], input[type="submit"], input[type="button"], summary')) return { kind: 'button', text: nameOf(el) };
  if (el.matches('input:not([type="hidden"]), select, textarea')) return { kind: 'field', text: nameOf(el), hint: el.getAttribute('placeholder') ?? '' };
  if (el instanceof HTMLImageElement) {
    if (el.hasAttribute('alt') && !el.alt.trim()) return null;
    return { kind: 'picture', text: el.alt.trim(), hint: el.currentSrc.startsWith('data:') ? '' : decodeURIComponent(el.currentSrc.split(/[?#]/)[0]!.split('/').pop() ?? '').slice(0, 40) };
  }
  return null;
}

/** Everything in reading order. Text that only wraps other things is left to them. */
function read(limit: number): AssistantLine[] {
  const lines: AssistantLine[] = [];
  const visit = (el: Element): void => {
    if (lines.length >= limit || hiddenFromReaders(el) || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|IFRAME)$/i.test(el.tagName)) return;
    if (el !== document.body && !isSeen(el) && el.getBoundingClientRect().height > 2) return;
    const line = lineFor(el);
    if (line) {
      const lost = !line.text;
      lines.push({ ...line, text: short(line.text, 160), box: boxOf(el), ...(lost ? { lost } : {}) });
      return;
    }
    const mine = ownText(el);
    const blocks = [...el.children].some((c) => lineFor(c) || c.children.length || /^(P|DIV|UL|OL|LI|SECTION|ARTICLE|TABLE|DL)$/.test(c.tagName));
    if (mine.length > 1 && !blocks) {
      lines.push({ kind: 'text', text: short(words(el), 220), box: boxOf(el) });
      return;
    }
    if (mine.length > 1) lines.push({ kind: 'text', text: short(mine, 220), box: boxOf(el) });
    for (const child of el.children) visit(child);
  };
  visit(document.body);
  return lines;
}

const wordsIn = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];

/** How many of the words on the screen are already in the file the server sends, before any script has run. */
function ready(raw: string): number {
  const holder = new DOMParser().parseFromString(raw, 'text/html');
  for (const el of holder.querySelectorAll('script, style, noscript, template')) el.remove();
  const sent = new Set(wordsIn(holder.body?.textContent ?? ''));
  const shown = [...new Set(wordsIn(document.body.innerText))];
  if (shown.length < 8) return 1;
  return Math.round((shown.filter((w) => sent.has(w)).length / shown.length) * 100) / 100;
}

/** Readers that look things up for people. Search engines come first, because the others often ask them. */
const READERS = ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'PerplexityBot', 'Applebot'];

/** A small reader for robots.txt: the longest rule that fits decides, and a group of its own beats the one for everybody. */
export function allowed(robots: string, reader: string, path: string): boolean {
  const groups: { names: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let open = false;
  for (const line of robots.split(/\r?\n/)) {
    const [, key, value] = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line) ?? [];
    if (!key) continue;
    if (key.toLowerCase() === 'user-agent') {
      if (!open) groups.push({ names: [], rules: [] });
      groups[groups.length - 1]!.names.push(value!.trim().toLowerCase());
      open = true;
    } else if (groups.length) {
      open = false;
      if (value!.trim()) groups[groups.length - 1]!.rules.push({ allow: key.toLowerCase() === 'allow', path: value!.trim() });
    }
  }
  const mine = groups.filter((g) => g.names.includes(reader.toLowerCase()));
  const rules = (mine.length ? mine : groups.filter((g) => g.names.includes('*'))).flatMap((g) => g.rules);
  const fits = rules.filter((r) => new RegExp(`^${r.path.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}`).test(path)).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
  return fits[0]?.allow ?? true;
}

const TITLES: Record<FactName, string> = {
  name: 'Who this is', about: 'What they do', phone: 'Phone number', hours: 'Opening hours', address: 'Address', action: 'What to press',
};

let raw: string | null = null;
let robots: string | null = null;
let guided = false;

/** Asks for the files an assistant would start with. The page may refuse, and then nothing is claimed. */
export async function askServer(): Promise<void> {
  const get = async (url: string): Promise<string | null> => {
    try {
      const answer = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(3500) });
      return answer.ok ? (await answer.text()).slice(0, 1_500_000) : null;
    } catch {
      return null;
    }
  };
  const [page, rules, guide] = await Promise.all([get(pageUrl().href), ...['/robots.txt', '/llms.txt'].map((path) => get(new URL(path, pageUrl()).href))]);
  raw = page ?? null;
  robots = rules && !/<html/i.test(rules) ? rules : null;
  guided = Boolean(guide && /^\s*#/.test(guide));
}

/** What the server said about readers that aren't people. */
export const askedServer = (): { share: number | null; welcome: boolean; guided: boolean } => ({
  share: raw === null ? null : ready(raw),
  welcome: robots === null || READERS.every((name) => allowed(robots!, name, pageUrl().pathname)),
  guided,
});

export function assistantView(): AssistantView {
  const found = facts();
  // A phone number, a place or opening hours are only missed where people would expect them.
  const names = (['name', 'about', 'phone', 'hours', 'address', 'action'] as FactName[])
    .filter((name) => found.local || !/phone|hours|address/.test(name) || found[name].source !== 'missing');
  const known: AssistantFact[] = names.map((name) => ({ label: TITLES[name], text: found[name].text, source: found[name].source }));
  return {
    ready: raw === null ? null : ready(raw),
    readers: READERS.map((name) => ({ name, welcome: robots === null || allowed(robots, name, pageUrl().pathname) })),
    facts: known,
    lines: read(LIMIT),
  };
}

/** Things that keep readers without eyes out of the page. */
export function assistantFaults(): { rule: string; value?: number; data?: Record<string, string> }[] {
  const out: { rule: string; value?: number; data?: Record<string, string> }[] = [];
  const share = raw === null ? null : ready(raw);
  if (share !== null && share < 0.5) out.push({ rule: 'needs-js', value: Math.round(share * 100) });
  const orders = document.querySelector('meta[name="robots" i], meta[name="googlebot" i]')?.getAttribute('content') ?? '';
  if (/noindex|none/i.test(orders)) out.push({ rule: 'noindex' });
  if (robots !== null) {
    const out_ = READERS.filter((name) => !allowed(robots!, name, pageUrl().pathname));
    if (out_.some((n) => /Googlebot|Bingbot/.test(n))) out.push({ rule: 'search-blocked', data: { names: out_.join(', ') } });
    else if (out_.length) out.push({ rule: 'readers-blocked', data: { names: out_.join(', ') } });
  }
  return out;
}
