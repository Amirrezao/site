import { chroma, contrast, hex, luminance, over, parseColor, pushApart, type Rgba } from './color';
import {
  backdrop, boxOf, find, isSeen, looksLikeButton, loudest, needed, ownText, pageUrl, pathOf, selectorFor, selectorsFor, strongSelectorFor, textElements, words, wordsInSight,
} from './dom';
import { localData } from './business';
import { barItems } from './errands';
import { standIn } from './eyes';
import { guessLanguage } from './language';
import { plainPhone } from './phone';
import { images } from './pictures';
import { BAR_LABEL, barHtml } from './bar';
import { barCss, planBar } from './reach';
import { straighten } from './seams';
import { mend, tornBy } from './stretch';
import type { BarItem, Change, RawIssue } from './contract';

const STYLE_ID = 'site-fixes';

const same = (a: string, b: string): boolean => a.replace(/\s+/g, '') === b.replace(/\s+/g, '');

/**
 * A rule for a whole class also reaches elements that had no problem. This tells which of them
 * may come along: they have to look the same today, and the change must do them no harm.
 */
function harmless(decls: Record<string, string>, twin: Element): (other: Element) => boolean {
  const now = getComputedStyle(twin);
  const { color } = decls;
  const ground = decls['background-color'];
  return (other) => {
    const style = getComputedStyle(other);
    if (!Object.keys(decls).every((prop) => same(style.getPropertyValue(prop), now.getPropertyValue(prop)))) return false;
    if (decls['text-align']) return false;
    if (decls['max-width'] && /center|right|end/.test(style.textAlign)) return false;
    if (!color && !ground) return true;
    // An empty box behind the words knows nothing about them, so nobody can tell what it would do there.
    if (ground && !ownText(other) && !words(other)) return false;
    const readable = [other, ...other.querySelectorAll('*')].slice(0, 60).filter((el) => ownText(el));
    return readable.every((el) => {
      const own = getComputedStyle(el);
      if (color && !same(own.color, style.color)) return true;
      const behind = backdrop(el);
      if (ground && behind.owner !== other) return true;
      if (behind.picture) return false;
      return contrast(parseColor(color ?? own.color), ground ? parseColor(ground) : behind.color) >= needed(own);
    });
  };
}

/** One change for every selector, so each can be taken back on its own. The patch joins them again. */
function group(rule: string, wanted: Map<string, { decls: Record<string, string>; els: Element[] }>): Change[] {
  return [...wanted.values()].flatMap(({ decls, els }) =>
    selectorsFor(els, harmless(decls, els[0]!)).map((found) => ({
      kind: 'css' as const,
      rule,
      selector: found.selector,
      decls,
      paths: found.els.map(pathOf),
    })),
  );
}

function plan(rule: string, els: Element[], decide: (el: Element) => Record<string, string> | null): Change[] {
  const wanted = new Map<string, { decls: Record<string, string>; els: Element[] }>();
  for (const el of els) {
    const decls = decide(el);
    if (!decls) continue;
    const key = JSON.stringify(decls);
    const known = wanted.get(key);
    if (known) known.els.push(el);
    else wanted.set(key, { decls, els: [el] });
  }
  return group(rule, wanted);
}

const nearWhite = (c: Rgba): boolean => luminance(c) > 0.85;

interface Repaint {
  target: Element;
  decls: Record<string, string>;
}

/**
 * On a ground of medium depth neither black nor white is clear enough. Then the ground itself gets
 * a little deeper, as long as every other word on it can still be read.
 */
function deepen(el: Element, ground: Element, color: Rgba, ink: Rgba, need: number): Repaint[] {
  const deeper = pushApart(color, [255, 255, 255, 1], need);
  if (!deeper || luminance(ink) < luminance(color)) return [];
  // The ground can also be an empty box that lies behind the words and holds none of them.
  for (const other of ground.contains(el) ? ground.querySelectorAll('*') : textElements()) {
    if (!ownText(other)) continue;
    const behind = backdrop(other);
    if (behind.owner !== ground || behind.picture) continue;
    const style = getComputedStyle(other);
    const words = parseColor(style.color);
    // What waits in a closed menu may lose a little, but not too much.
    const least = isSeen(other) ? needed(style) : 3;
    if (contrast(words, deeper) < Math.min(least, contrast(words, color))) return [];
  }
  const repaint: Repaint[] = [{ target: ground, decls: { 'background-color': hex(deeper) } }];
  if (contrast(over(ink, deeper), deeper) < need) {
    const lighter = pushApart(over(ink, deeper), deeper, need - 0.25);
    repaint.push({ target: el, decls: { color: hex(lighter ?? [255, 255, 255, 1]) } });
  }
  return repaint;
}

function contrastFix(el: Element, need: number): Repaint[] {
  const style = getComputedStyle(el);
  const ink = parseColor(style.color);
  const behind = backdrop(el);
  if (behind.picture) return [];
  const box = behind.owner;
  // A white label on a coloured button. A strong colour gets a little deeper; a light one,
  // such as gold, keeps its shade and gets dark words, because deep gold turns to mud.
  if (box && nearWhite(ink) && !nearWhite(behind.color) && looksLikeButton(box)) {
    if (luminance(behind.color) < 0.3) {
      const deeper = pushApart(behind.color, [255, 255, 255, 1], need);
      if (deeper) return [{ target: box, decls: { 'background-color': hex(deeper) } }];
    } else {
      const dark = pushApart(behind.color, behind.color, Math.max(need, 7));
      if (dark) return [{ target: el, decls: { color: hex(dark) } }];
    }
  }
  const plain = chroma(ink) < 0.02 && chroma(behind.color) > 0.025;
  // White words on a strong colour stay white, and the colour gets a little deeper, like on a button.
  if (plain && box && luminance(behind.color) < 0.3 && luminance(over(ink, behind.color)) > luminance(behind.color)) {
    const repaint = deepen(el, box, behind.color, ink, need);
    if (repaint.length) return repaint;
  }
  // Otherwise white or grey words take on a deep tone of the colour behind them.
  const better = plain ? pushApart(behind.color, behind.color, need, 0.09) : pushApart(ink, behind.color, need);
  if (better) return [{ target: el, decls: { color: hex(better) } }];
  return box ? deepen(el, box, behind.color, ink, need) : [];
}

const els = (issue: RawIssue): Element[] =>
  issue.nodes.map((n) => find(n.path)).filter((el): el is Element => el !== null);

/** The repair for each rule. Rules that need words or a decision return nothing here. */
export function planFixes(issues: RawIssue[]): Change[] {
  const changes: Change[] = [];
  for (const issue of issues) {
    const found = els(issue);
    if (!found.length) continue;
    switch (issue.rule) {
      case 'contrast': {
        const wanted = new Map<string, { decls: Record<string, string>; els: Element[] }>();
        issue.nodes.forEach((n) => {
          const el = find(n.path);
          if (!el) return;
          for (const { target, decls } of contrastFix(el, Number(n.data?.need ?? 4.5))) {
            const key = JSON.stringify(decls);
            const known = wanted.get(key);
            if (!known) wanted.set(key, { decls, els: [target] });
            else if (!known.els.includes(target)) known.els.push(target);
          }
        });
        changes.push(...group(issue.rule, wanted));
        break;
      }
      case 'text-tiny':
        changes.push(...plan(issue.rule, found, () => ({ 'font-size': '14px' })));
        break;
      case 'text-small':
        changes.push(...plan(issue.rule, found, () => ({ 'font-size': '16px', 'line-height': '1.6' })));
        break;
      case 'lines-tight':
        changes.push(...plan(issue.rule, found, () => ({ 'line-height': '1.6' })));
        break;
      case 'lines-long':
        changes.push(...plan(issue.rule, found, (el): Record<string, string> =>
          getComputedStyle(el).textAlign === 'center' ? { 'max-width': '68ch', 'margin-inline': 'auto' } : { 'max-width': '68ch' }));
        break;
      case 'long-centred':
        changes.push(...plan(issue.rule, found, () => ({ 'text-align': 'start' })));
        break;
      case 'tap-tiny':
        changes.push(...plan(issue.rule, found, (el) => tapFix(el, 44)));
        break;
      case 'tap-small':
        changes.push(...plan(issue.rule, found, (el) => tapFix(el, 44)));
        break;
      case 'input-zoom':
        changes.push(...plan(issue.rule, found, () => ({ 'font-size': '16px' })));
        break;
      case 'sideways':
        changes.push(...plan(issue.rule, found, sidewaysFix));
        break;
      case 'phone-plain':
        for (const el of found) {
          const phone = plainPhone(el);
          if (phone) changes.push({ kind: 'phone', rule: issue.rule, path: pathFor(issue, el), selector: selectorFor(el), ...phone });
        }
        break;
      case 'button-blends':
        // An outline in the colour of its own words is enough to see where the button is, and it fits every design.
        changes.push(...plan(issue.rule, found, (el) => ({ 'box-shadow': `0 0 0 2px ${hex(over(parseColor(getComputedStyle(el).color), backdrop(el).color))}` })));
        break;
      case 'seam':
        for (const n of issue.nodes) {
          const el = find(n.path);
          // Its neighbours are fine where they are, so this has to reach one element and no other.
          if (el) changes.push({ kind: 'css', rule: issue.rule, selector: selectorFor(el), decls: straighten(el, n.data ?? {}), paths: [n.path] });
        }
        break;
      case 'link-in-text':
        changes.push(...plan(issue.rule, found, () => ({ 'text-decoration': 'underline', 'text-underline-offset': '0.2em' })));
        break;
      case 'photo-gone':
        for (const photo of new Set(issue.nodes.map((n) => String(n.data?.photo ?? '')))) {
          const el = find(photo);
          const ink = String(issue.nodes.find((n) => n.data?.photo === photo)?.data?.fg ?? '#ffffff');
          if (el) changes.push(...plan(issue.rule, [el], () => ({ 'background-color': standIn(ink) })));
        }
        break;
      case 'stretch':
      case 'text-grows': {
        const wanted = new Map<string, { decls: Record<string, string>; els: Element[] }>();
        for (const { el, kind } of tornBy(issue.nodes.map((n) => ({ path: n.path, kind: String(n.data?.kind ?? '') })))) {
          for (const { target, decls } of mend(el, kind)) {
            const key = JSON.stringify(decls);
            const known = wanted.get(key);
            if (!known) wanted.set(key, { decls, els: [target] });
            else if (!known.els.includes(target)) known.els.push(target);
          }
        }
        changes.push(...group(issue.rule, wanted));
        break;
      }
      case 'no-local-data': {
        const html = localData();
        if (html) changes.push({ kind: 'head', rule: issue.rule, html });
        break;
      }
      case 'html-has-lang':
      case 'lang-wrong':
        changes.push({ kind: 'attr', rule: issue.rule, path: 'html', selector: 'html', name: 'lang', value: guessLanguage() });
        break;
      case 'meta-viewport':
      case 'no-viewport':
        changes.push({ kind: 'head', rule: issue.rule, html: '<meta name="viewport" content="width=device-width, initial-scale=1">' });
        break;
      case 'label':
      case 'select-name':
        for (const el of found) {
          const name = nameField(el);
          if (!name) continue;
          const at = { rule: issue.rule, path: pathFor(issue, el), selector: selectorFor(el) };
          // When nothing on the screen says what belongs here either, everybody needs the name, not only screen readers.
          if (issue.rule === 'label' && isBare(el)) changes.push({ kind: 'label', ...at, value: name });
          else changes.push({ kind: 'attr', ...at, name: 'aria-label', value: name });
        }
        break;
      case 'link-name':
      case 'button-name':
      case 'input-button-name':
        for (const el of found) {
          const name = nameAction(el);
          if (name) changes.push({ kind: 'attr', rule: issue.rule, path: pathFor(issue, el), selector: selectorFor(el), name: 'aria-label', value: name });
        }
        break;
      default:
        break;
    }
  }
  const bar = planBar(barItems(issues));
  if (bar) changes.push(bar);
  return changes;
}

const pathFor = (issue: RawIssue, el: Element): string => issue.nodes.find((n) => find(n.path) === el)?.path ?? '';

/** True when the things inside lie below each other, like the lines of a menu button. */
function isStack(el: Element): boolean {
  const [first, second] = [...el.children].filter(isSeen).map((part) => part.getBoundingClientRect());
  return first !== undefined && second !== undefined && !ownText(el) && second.top >= first.bottom - 1;
}

function tapFix(el: Element, height: number): Record<string, string> | null {
  if (el.matches('input[type="checkbox"], input[type="radio"]')) return { width: '24px', height: '24px' };
  const style = getComputedStyle(el);
  const inSentence = style.display === 'inline' && ownText(el.parentElement ?? el).length > 30;
  if (inSentence) return { 'padding-block': '6px' };
  if (el.matches('input, select, textarea')) return { 'min-height': `${height}px` };
  const row = getComputedStyle(el.parentElement ?? el).display;
  const named = [el, ...el.querySelectorAll('*')].some((part) => ownText(part) && isSeen(part));
  // Real buttons keep their content in the middle by themselves. A link has to be told, and the three lines of a menu stay below each other.
  const decls: Record<string, string> = el.matches('button') ? { 'min-height': `${height}px` } : {
    display: /flex|grid/.test(row) || style.display !== 'block' ? 'inline-flex' : 'flex',
    ...(isStack(el) ? { 'flex-direction': 'column', 'justify-content': 'center' } : {}),
    ...(isStack(el) && named ? {} : { 'align-items': 'center' }),
    'min-height': `${height}px`,
  };
  if (named && looksLikeButton(el)) {
    if (decls.display) decls['justify-content'] = 'center';
    if (parseFloat(style.paddingLeft) < 16) decls['padding-inline'] = '18px';
  } else if (!named && boxOf(el).w < 44) {
    decls['min-width'] = `${height}px`;
    if (decls.display) decls['justify-content'] = 'center';
  }
  return decls;
}

function sidewaysFix(el: Element): Record<string, string> {
  if (el.matches('img, video, iframe, svg, canvas')) return { 'max-width': '100%', height: 'auto' };
  if (el.matches('table')) return { display: 'block', 'max-width': '100%', 'overflow-x': 'auto' };
  if (el.matches('pre, code')) return { 'max-width': '100%', 'overflow-x': 'auto' };
  const style = getComputedStyle(el);
  if (/flex/.test(style.display) && style.flexWrap === 'nowrap') return { 'flex-wrap': 'wrap', 'max-width': '100%' };
  return { 'max-width': '100%', 'min-width': '0', 'box-sizing': 'border-box' };
}

const tidy = (s: string): string => {
  const clean = s.replace(/[_\-[\]]+/g, ' ').replace(/\s+/g, ' ').replace(/[*:]+$/, '').trim();
  return clean ? clean[0]!.toUpperCase() + clean.slice(1) : '';
};

/** The words right in front of a field, which often were meant to be its name. */
const wordsBefore = (el: Element): string => {
  const before = el.previousElementSibling ?? el.parentElement?.previousElementSibling;
  const text = before && !before.querySelector('input, select, textarea, button') ? words(before) : '';
  return text.length < 40 ? text : '';
};

const isBare = (el: Element): boolean => !el.getAttribute('placeholder') && !wordsBefore(el);

function nameField(el: Element): string {
  const near = tidy(wordsBefore(el));
  if (near) return near;
  const own = el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('name') || el.id || '';
  if (/mail/i.test(own) || el.getAttribute('type') === 'email') return 'Email';
  if (/phone|tel/i.test(own) || el.getAttribute('type') === 'tel') return 'Phone';
  if (/search|^q$|^s$/i.test(own) || el.getAttribute('type') === 'search') return 'Search';
  return tidy(own).slice(0, 40);
}

const PLACES: [RegExp, string][] = [
  [/instagram/i, 'Instagram'],
  [/facebook|fb\.com/i, 'Facebook'],
  [/twitter|x\.com/i, 'X'],
  [/linkedin/i, 'LinkedIn'],
  [/youtube/i, 'YouTube'],
  [/tiktok/i, 'TikTok'],
  [/pinterest/i, 'Pinterest'],
  [/github/i, 'GitHub'],
  [/dribbble/i, 'Dribbble'],
  [/behance/i, 'Behance'],
  [/telegram|t\.me/i, 'Telegram'],
  [/threads\.(net|com)/i, 'Threads'],
  [/bluesky|bsky/i, 'Bluesky'],
  [/tripadvisor/i, 'Tripadvisor'],
  [/yelp/i, 'Yelp'],
  [/whatsapp|wa\.me/i, 'WhatsApp'],
  [/^mailto:/i, 'Send an email'],
  [/^tel:/i, 'Call us'],
  [/maps/i, 'Open the map'],
  [/cart|basket|bag/i, 'Basket'],
  [/search/i, 'Search'],
  [/menu|nav|burger|toggle/i, 'Menu'],
  [/close|dismiss/i, 'Close'],
];

function nameAction(el: Element): string {
  const hint = [el.getAttribute('href'), el.className, el.id, el.innerHTML.slice(0, 300)].join(' ');
  for (const [pattern, name] of PLACES) if (pattern.test(el.getAttribute('href') ?? '') || pattern.test(hint)) return name;
  // Icon fonts write the name of the icon in a class, such as "fa-dribbble" or "bi-arrow-up".
  const icon = /(?:fa|bi|icon|ti|ri|la|mdi|glyphicon|lucide|feather)-(?!fw|lg|sm|xs|\dx|solid|brands|regular|light|fill|line)([a-z][a-z-]{2,20})/.exec(el.innerHTML);
  if (icon) return tidy(icon[1]!);
  const href = el.getAttribute('href');
  if (href === '/' || href === './' || href === '#') return 'Home';
  return tidy((href ?? '').split(/[?#]/)[0]!.split('/').filter(Boolean).pop()?.replace(/\.\w+$/, '') ?? '').slice(0, 40);
}

/** A stronger shade of their own colour for words on a photo. */
export function inkFor(path: string, color: string): Change | null {
  const el = find(path);
  return el && { kind: 'css', rule: 'contrast-photo', selector: selectorFor(el), decls: { color }, paths: [path] };
}

/**
 * Shades a photo just enough for the words on it. On a background photo the shade is a soft
 * pool behind the words, so the edges keep their light; `even` asks for one flat shade instead.
 */
export function scrimFor(picturePath: string, ink: string, strength: number, words: string[], even = false): Change | null {
  const el = find(picturePath);
  if (!el) return null;
  const lightWords = luminance(parseColor(ink)) > 0.35;
  const shade = (k: number): string => `rgb(${lightWords ? '0 0 0' : '255 255 255'} / ${Math.round(k * 100) / 100})`;
  if (el.matches('img, video, canvas')) {
    return {
      kind: 'css',
      rule: 'contrast-photo',
      selector: selectorFor(el),
      decls: { filter: lightWords ? `brightness(${Math.round((1 - strength) * 100) / 100})` : `brightness(${1 + strength}) saturate(0.7)` },
      paths: [],
    };
  }
  const photo = relativeUrls(getComputedStyle(el).backgroundImage);
  // A photo in ::before is out of reach.
  if (photo === 'none') return null;
  const frame = el.getBoundingClientRect();
  const lines = words.map(find).filter((w): w is Element => w !== null).map((w) => w.getBoundingClientRect());
  const middle = lines.length
    ? (Math.min(...lines.map((r) => r.top)) + Math.max(...lines.map((r) => r.bottom))) / 2 - frame.top
    : frame.height / 2;
  const at = Math.round(Math.min(100, Math.max(0, (middle / frame.height) * 100)));
  // The pool stays at full strength as far as the furthest corner of the words.
  const wide = Math.max(0, ...lines.map((r) => Math.max(Math.abs(r.left - frame.left - frame.width / 2), Math.abs(r.right - frame.left - frame.width / 2)))) / (frame.width / 2);
  const tall = Math.max(0, ...lines.map((r) => Math.max(Math.abs(r.top - frame.top - middle), Math.abs(r.bottom - frame.top - middle)))) / Math.max(middle, frame.height - middle);
  const hold = Math.round(Math.min(100, Math.hypot(wide, tall) * 100));
  const veil = even
    ? `linear-gradient(${shade(strength)}, ${shade(strength)})`
    : `radial-gradient(farthest-side at 50% ${at}%, ${shade(strength + 0.03)} ${hold}%, ${shade(strength * 0.4)} ${hold + 70}%)`;
  return {
    kind: 'css',
    rule: 'contrast-photo',
    selector: selectorFor(el),
    decls: { 'background-image': `${veil}, ${photo}` },
    paths: [],
  };
}

const relativeUrls = (value: string): string =>
  value.replace(/url\("([^"]+)"\)/g, (whole, url: string) => {
    try {
      const u = new URL(url, pageUrl());
      return u.origin === pageUrl().origin ? `url("${u.pathname}${u.search}")` : whole;
    } catch {
      return whole;
    }
  });

/** Repairs that belong to small screens and should leave the laptop design alone. */
const PHONE_ONLY = new Set([
  'tap-tiny', 'tap-small', 'text-tiny', 'text-small', 'input-zoom', 'sideways', 'long-centred', 'lines-tight',
]);

const indent = (css: string): string => css.replace(/^(?=.)/gm, '  ');

/**
 * Turns changes into CSS a person can read: one comment per problem, small-screen repairs
 * in one media query. Declarations that lose to the site's own rules get !important.
 */
export function toCss(changes: Change[], labels: Record<string, string> = {}, strong: string[] = []): string {
  const force = new Set(strong);
  const byRule = new Map<string, Map<string, Record<string, string>>>();
  const written = new Map<string, Record<string, string>>();
  for (const c of changes) {
    if (c.kind !== 'css' || !c.selector) continue;
    const blocks = byRule.get(c.rule) ?? new Map<string, Record<string, string>>();
    const decls = { ...(blocks.get(c.selector) ?? {}), ...c.decls };
    blocks.set(c.selector, decls);
    byRule.set(c.rule, blocks);
    if (PHONE_ONLY.has(c.rule)) continue;
    // A later repair of the same thing replaces the earlier one, instead of piling up.
    for (const prop of Object.keys(c.decls)) {
      const earlier = written.get(`${c.selector}|${prop}`);
      if (earlier && earlier !== decls) delete earlier[prop];
      written.set(`${c.selector}|${prop}`, decls);
    }
  }
  const everywhere: string[] = [];
  const phone: string[] = [];
  for (const [rule, blocks] of byRule) {
    // Selectors that need the same lines share one block, the way a person would write it.
    const bodies = new Map<string, string[]>();
    for (const [selector, decls] of blocks) {
      const lines = Object.entries(decls).map(
        ([prop, value]) => `  ${prop}: ${value}${force.has(`${selector}|${prop}`) ? ' !important' : ''};`,
      );
      if (!lines.length) continue;
      const text = lines.join('\n');
      bodies.set(text, [...(bodies.get(text) ?? []), selector]);
    }
    const body = [...bodies].map(([lines, selectors]) => `${selectors.join(',\n')} {\n${lines}\n}`).join('\n\n');
    if (!body) continue;
    const label = labels[rule];
    (PHONE_ONLY.has(rule) ? phone : everywhere).push(label ? `/* ${label} */\n${body}` : body);
  }
  const bar = changes.find((c) => c.kind === 'bar');
  if (bar) {
    everywhere.push('.quick-contact {\n  display: none;\n}');
    phone.push(`/* ${BAR_LABEL} */\n${barCss(bar)}`);
  }
  if (phone.length) everywhere.push(`@media (max-width: 760px) {\n${indent(phone.join('\n\n'))}\n}`);
  return everywhere.join('\n\n');
}

function setStyle(css: string): void {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
  }
  style.textContent = css;
  document.head.append(style);
}

/** True when this element already has the value it was meant to get. */
function took(el: HTMLElement | SVGElement, prop: string, value: string): boolean {
  const now = getComputedStyle(el).getPropertyValue(prop);
  const old = el.style.getPropertyValue(prop);
  const rank = el.style.getPropertyPriority(prop);
  el.style.setProperty(prop, value, 'important');
  const wished = getComputedStyle(el).getPropertyValue(prop);
  if (old) el.style.setProperty(prop, old, rank);
  else el.style.removeProperty(prop);
  return now === wished;
}

const membersOf = (c: Extract<Change, { kind: 'css' }>): (HTMLElement | SVGElement)[] =>
  (c.paths.length ? c.paths.map(find) : [document.querySelector(c.selector)])
    .filter((el) => el instanceof HTMLElement || el instanceof SVGElement);

/** Two repairs may set the same thing on one element. Only the last one is meant to win. */
function lastWord(changes: Change[]): (c: Change, el: Element, prop: string) => boolean {
  const last = new Map<Element, Map<string, Change>>();
  // Repairs for phones are written at the end, so they come after all the others.
  const order = [...changes.filter((c) => !PHONE_ONLY.has(c.rule)), ...changes.filter((c) => PHONE_ONLY.has(c.rule))];
  for (const c of order) {
    if (c.kind !== 'css') continue;
    for (const el of membersOf(c)) {
      const props = last.get(el) ?? new Map<string, Change>();
      for (const prop of Object.keys(c.decls)) props.set(prop, c);
      last.set(el, props);
    }
  }
  const place = new Map(order.map((c, i) => [c, i]));
  return (c, el, prop) => {
    const all = last.get(el);
    if (all?.get(prop) !== c) return false;
    // When padding-inline follows on padding, a part of the padding is lost on purpose.
    return ![...all].some(([other, by]) => other.startsWith(`${prop}-`) && place.get(by)! > place.get(c)!);
  };
}

/**
 * Looks for repairs that lost to a stronger rule of the site. When only some elements of a
 * group lost, they get a line of their own; when all of them did, the line gets !important.
 */
function settle(changes: Change[]): { changes: Change[]; strong: string[] } {
  const strong: string[] = [];
  const next: Change[] = [];
  const counts = lastWord(changes);
  for (const c of changes) {
    next.push(c);
    if (c.kind !== 'css' || !c.selector) continue;
    const members = membersOf(c);
    const alone = new Map<Element, Record<string, string>>();
    for (const [prop, value] of Object.entries(c.decls)) {
      const lost = members.filter((el) => counts(c, el, prop) && !took(el, prop, value));
      if (!lost.length) continue;
      if (lost.length === members.length) strong.push(`${c.selector}|${prop}`);
      else for (const el of lost) alone.set(el, { ...(alone.get(el) ?? {}), [prop]: value });
    }
    const wanted = new Map<string, { decls: Record<string, string>; els: Element[] }>();
    for (const [el, decls] of alone) {
      const key = JSON.stringify(decls);
      const known = wanted.get(key);
      if (known) known.els.push(el);
      else wanted.set(key, { decls, els: [el] });
    }
    next.push(...group(c.rule, wanted));
  }
  return { changes: next, strong };
}

/** A few sites shout louder than !important alone. What still lost gets its strongest name, and then an even louder one. */
function insist(changes: Change[], name = strongSelectorFor, among = changes): { changes: Change[]; strong: string[] } {
  const extra: Change[] = [];
  const strong: string[] = [];
  const counts = lastWord(among);
  for (const c of changes) {
    if (c.kind !== 'css') continue;
    for (const el of membersOf(c).slice(0, 40)) {
      const lost = Object.entries(c.decls).filter(([prop, value]) => counts(c, el, prop) && !took(el, prop, value));
      if (!lost.length) continue;
      const selector = name(el);
      extra.push({ kind: 'css', rule: c.rule, selector, decls: Object.fromEntries(lost), paths: [pathOf(el)] });
      for (const [prop] of lost) strong.push(`${selector}|${prop}`);
    }
  }
  return { changes: extra, strong };
}

/** The way back from the last try, so that every try starts from the page as the site made it. */
let undo: (() => void)[] = [];

/** Applies every change to the page and returns the exact CSS that was used. */
export function apply(changes: Change[], labels: Record<string, string> = {}): string {
  for (const step of undo.reverse()) step();
  undo = [];
  // The head comes first: with a viewport line the page has another width, and other CSS applies.
  for (const c of changes) {
    if (c.kind === 'head') putInHead(c.html);
    if (c.kind === 'bar') putBar(c.items);
  }
  setStyle(toCss(changes));
  const first = settle(changes);
  setStyle(toCss(first.changes, {}, first.strong));
  const second = settle(first.changes);
  const strong = [...first.strong, ...second.strong];
  setStyle(toCss(first.changes, {}, strong));
  const last = insist(first.changes);
  let all: Change[] = [...first.changes, ...last.changes];
  strong.push(...last.strong);
  let css = toCss(all, labels, strong);
  setStyle(css);
  const loud = last.changes.length ? insist(last.changes, (el) => loudest(strongSelectorFor(el)), all) : last;
  if (loud.changes.length) {
    // The louder line takes the place of the one that wasn't heard.
    const heard = new Set(loud.changes.flatMap((c) => (c.kind === 'css' ? Object.keys(c.decls).map((prop) => `${c.paths[0]}|${prop}`) : [])));
    const useful = last.changes.filter((c) => c.kind === 'css' && !Object.keys(c.decls).every((prop) => heard.has(`${c.paths[0]}|${prop}`)));
    all = [...first.changes, ...useful, ...loud.changes];
    css = toCss(all, labels, [...strong, ...loud.strong]);
    setStyle(css);
  }
  for (const c of changes) {
    if (c.kind === 'css' || c.kind === 'head' || c.kind === 'bar') continue;
    const el = find(c.path);
    if (!el) continue;
    if (c.kind === 'attr') {
      const old = el.getAttribute(c.name);
      el.setAttribute(c.name, c.value);
      undo.push(() => (old === null ? el.removeAttribute(c.name) : el.setAttribute(c.name, old)));
    } else if (c.kind === 'label') {
      const label = document.createElement('label');
      const had = el.id;
      el.id ||= `field-${c.value.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      label.htmlFor = el.id;
      label.textContent = c.value;
      el.before(label);
      undo.push(() => {
        label.remove();
        if (!had) el.removeAttribute('id');
      });
    } else if (c.kind === 'text') {
      // New words take the place of the old ones, and an arrow or an icon beside them stays.
      const [first, ...rest] = wordsInSight(el);
      if (!first) continue;
      const old = [first, ...rest].map((node) => [node, node.data] as const);
      first.data = c.value;
      for (const node of rest) node.data = '';
      undo.push(() => old.forEach(([node, data]) => (node.data = data)));
    } else wrapPhone(el, c.text, c.tel);
  }
  return css;
}

function putInHead(html: string): void {
  const holder = document.createElement('template');
  holder.innerHTML = html;
  for (const el of [...holder.content.children]) {
    const key = el.getAttribute('name') ?? el.getAttribute('property');
    const old = key ? document.head.querySelector(`meta[name="${key}"], meta[property="${key}"]`) : null;
    old?.remove();
    document.head.append(el);
    undo.push(() => {
      // Chrome keeps the last viewport line it has seen, even when it is gone. 980 is what it uses without one.
      if (key === 'viewport' && !old) el.setAttribute('content', 'width=980');
      el.remove();
      if (old) document.head.append(old);
    });
  }
}

/** Puts the bar at the end of the page, and gives the places it jumps to a name. */
function putBar(items: BarItem[]): void {
  for (const { href, path } of items) {
    const place = path ? find(path) : null;
    if (!place || place.id || !href.startsWith('#') || document.getElementById(href.slice(1))) continue;
    place.id = href.slice(1);
    undo.push(() => place.removeAttribute('id'));
  }
  const holder = document.createElement('template');
  holder.innerHTML = barHtml(items);
  const bar = holder.content.firstElementChild!;
  document.body.append(bar);
  undo.push(() => bar.remove());
}

function wrapPhone(el: Element, text: string, tel: string): void {
  for (const n of [...el.childNodes]) {
    if (n.nodeType !== Node.TEXT_NODE) continue;
    const at = (n.textContent ?? '').indexOf(text);
    if (at < 0) continue;
    const link = document.createElement('a');
    link.href = `tel:${tel}`;
    link.textContent = text;
    link.style.color = 'inherit';
    const rest = (n as Text).splitText(at);
    rest.splitText(text.length);
    rest.replaceWith(link);
    undo.push(() => {
      link.replaceWith(rest);
      el.normalize();
    });
    return;
  }
}

/**
 * Width and height for pictures that make the page jump. Attributes act like CSS, so a side
 * the stylesheet leaves open has to be told to stay open.
 */
export function sizePictures(): Change[] {
  const changes: Change[] = [];
  const open: Record<'width' | 'height', Element[]> = { width: [], height: [] };
  const isAuto = (el: Element, side: 'width' | 'height'): boolean => String(el.computedStyleMap().get(side)) === 'auto';
  for (const image of images()) {
    if (image.sized || image.background || !image.natural[0] || changes.length > 60) continue;
    const el = find(image.path);
    if (!el) continue;
    // width="100%" is a rule for the layout, and a number in its place would change the page. The shape is enough here.
    if (/%/.test(`${el.getAttribute('width')}${el.getAttribute('height')}`)) {
      changes.push({ kind: 'css', rule: 'jumps', selector: selectorFor(el), decls: { 'aspect-ratio': image.natural.join(' / '), height: 'auto' }, paths: [image.path] });
      continue;
    }
    const loose = (['height', 'width'] as const).find((side) => isAuto(el, side));
    if (loose) open[loose].push(el);
    const base = { kind: 'attr' as const, rule: 'jumps', path: image.path, selector: selectorFor(el), loose };
    changes.push(
      { ...base, name: 'width', value: String(image.natural[0]) },
      { ...base, name: 'height', value: String(image.natural[1]) },
    );
  }
  for (const side of ['height', 'width'] as const) {
    if (!open[side].length) continue;
    const other = side === 'height' ? 'width' : 'height';
    for (const { selector } of selectorsFor(open[side], (el) => isAuto(el, side) && (side === 'height' || !isAuto(el, other)))) {
      changes.push({ kind: 'css', rule: 'jumps', selector, decls: { [side]: 'auto' }, paths: [] });
    }
  }
  return changes;
}
