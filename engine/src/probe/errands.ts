/**
 * Three errands nearly every customer comes with: to call, to see when the place is open, and to
 * find it. The page is walked for each of them, and the walk is counted in screens and taps.
 */
import { facts, streetOf } from './business';
import type { BarItem, Errand, ErrandName, RawIssue } from './contract';
import { boxOf, isSeen, pathOf, short, words } from './dom';
import { wrongLanguage } from './language';
import { anchorOf, barWords, screensTo, waysToCall } from './reach';

/** Links to a map open the way there. */
const MAP = /google\.[a-z.]+\/maps|maps\.google|goo\.gl\/maps|maps\.app\.goo|maps\.apple|openstreetmap|bing\.com\/maps|waze\.com|^geo:/i;

/** Other pages that may have the answer, by the words people look for. */
const ELSEWHERE: Record<ErrandName, RegExp> = {
  call: /contact|kontakt|contacto|contatti|call us|get in touch|تماس|اتصل/i,
  hours: /hours|opening|öffnungszeiten|horaires?|horario|orari|openingstijden|visit|besuch|contact|kontakt|contacto|contatti|ساعت/i,
  address: /find us|directions|location|visit|anfahrt|besuch|où nous trouver|dónde|dove siamo|contact|kontakt|contacto|contatti|آدرس/i,
};

/** A link to another page of the same website, and how far away it is. */
function elsewhere(name: ErrandName): { el: Element; text: string } | null {
  const here = location.href.split('#')[0];
  for (const el of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const text = words(el);
    if (!text || text.length > 40 || !ELSEWHERE[name].test(text)) continue;
    const to = el.href.split('#')[0];
    if (to === here || !/^https?:/.test(el.href)) continue;
    return { el, text };
  }
  return null;
}

const nowhere = (name: ErrandName): Errand => {
  const other = elsewhere(name);
  if (!other) return { name, found: 'nowhere', text: '', screens: 0, taps: 0, byHand: false, box: null };
  // A link inside a closed menu takes one more tap.
  const open = isSeen(other.el);
  return {
    name, found: 'elsewhere', text: short(other.text, 40), screens: open ? screensTo(other.el) : 0,
    taps: open ? 1 : 2, byHand: false, box: open ? boxOf(other.el) : null,
  };
};

export function errands(): Errand[] {
  const known = facts();
  if (!known.local) return [];
  const bar = document.querySelector('.quick-contact');
  const link = (test: (href: string) => boolean): Element | undefined =>
    [...(bar?.querySelectorAll('a') ?? [])].find((a) => test(a.getAttribute('href') ?? ''));

  const way = waysToCall()[0];
  const call: Errand = way
    ? { name: 'call', found: 'here', text: way.text, screens: way.screens, taps: way.link ? 1 : 0, byHand: !way.link, box: boxOf(way.el) }
    : nowhere('call');

  const at = known.hours.path;
  const jump = at && link((href) => href.startsWith('#') && document.getElementById(href.slice(1))?.contains(at) === true);
  const hours: Errand = jump
    ? { name: 'hours', found: 'here', text: known.hours.text, screens: 0, taps: 1, byHand: false, box: boxOf(jump) }
    : at
      ? { name: 'hours', found: 'here', text: known.hours.text, screens: screensTo(at), taps: 0, byHand: false, box: boxOf(at) }
      : nowhere('hours');

  const place = known.address.path;
  const maps = [...document.querySelectorAll('a[href]')].filter((a) => MAP.test(a.getAttribute('href') ?? '') && isSeen(a))
    .sort((a, b) => screensTo(a) - screensTo(b))[0];
  const near = maps ?? place;
  const address: Errand = near
    ? { name: 'address', found: 'here', text: known.address.text || words(near), screens: screensTo(near), taps: maps ? 1 : 0, byHand: !maps, box: boxOf(near) }
    : nowhere('address');
  return [call, hours, address];
}

/** The links for the bar: only those things that really are far away. */
export function barItems(issues: RawIssue[]): BarItem[] {
  const far = (rule: string): RawIssue | undefined => issues.find((i) => i.rule === rule);
  if (!far('phone-far') && !far('hours-far') && !far('address-far')) return [];
  const known = facts();
  const [call, hours, way] = barWords(wrongLanguage()?.found ?? (document.documentElement.lang || 'en'));
  const items: BarItem[] = [];
  // Once there is a bar, the number belongs on it, wherever else it may be.
  if (known.tel) items.push({ rule: 'phone-far', text: call, href: `tel:${known.tel.replace(/[^\d+]/g, '')}` });
  if (far('hours-far') && known.hours.path) {
    items.push({ rule: 'hours-far', text: hours, href: `#${anchorOf(known.hours.path, 'hours')}`, path: pathOf(known.hours.path) });
  }
  if (far('address-far') && known.address.text) {
    const where = encodeURIComponent([known.name.text, streetOf(known.address.text)].filter(Boolean).join(', '));
    items.push({ rule: 'address-far', text: way, href: `https://www.google.com/maps/search/?api=1&query=${where}` });
  }
  // On its own there is room for the number, and people see what they are about to call.
  if (items.length === 1 && items[0]!.rule === 'phone-far' && known.phone.text && known.phone.text.length < 20) items[0]!.text = `${call} ${known.phone.text}`;
  return items;
}
