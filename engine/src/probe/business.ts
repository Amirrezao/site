/**
 * What somebody wants to know before they call, book or come by: the phone number, the opening
 * hours and the address. Read from the page the way a person would, and from its structured data.
 */
import { boxOf, isSeen, looksLikeButton, ownText, pageUrl, short, textElements, words } from './dom';
import type { Spotted } from './design';
import { plainPhone } from './phone';
import { screensTo, waysToCall } from './reach';

export type FactName = 'name' | 'about' | 'phone' | 'hours' | 'address' | 'action';

export interface Fact {
  /** What was found, or an empty string. */
  text: string;
  /** Written down for machines, or only somewhere in the text. */
  source: 'data' | 'page' | 'missing';
  path?: Element;
}

/** local: serves people nearby. door: has a place they can come to. */
export type Facts = Record<FactName, Fact> & { local: boolean; door: boolean; types: string[]; tel: string };

interface Thing {
  [key: string]: unknown;
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);

/** Every object in the page's structured data, also the ones inside a graph. */
function things(): Thing[] {
  const all: Thing[] = [];
  const walk = (value: unknown, depth: number): void => {
    if (!value || typeof value !== 'object' || depth > 5) return;
    if (Array.isArray(value)) return value.forEach((v) => walk(v, depth + 1));
    all.push(value as Thing);
    for (const inside of Object.values(value)) walk(inside, depth + 1);
  };
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      walk(JSON.parse(script.textContent ?? ''), 0);
    } catch {
      // Broken data is as good as none.
    }
  }
  return all;
}

const PLACE = /LocalBusiness|Restaurant|Cafe|Bakery|BarOrPub|Store|Shop|Salon|Dentist|Physician|Clinic|Hotel|Lodging|Florist|Garage|Repair|Gym|Spa|Attorney|Legal|Plumber|Electrician|Locksmith|Veterinary|FoodEstablishment|Business|ProfessionalService|MedicalOrganization/;

const DAY = '(?:mon|tue|wed|thu|fri|sat|sun|mo|di|mi|do|fr|sa|so|lun|mar|mer|jeu|ven|sam|dim|mié|jue|vie|sáb|dom|gio|sab|seg|ter|qua|qui|sex|ma|wo|vr|za|zo|daily|every day|weekdays|weekends|täglich)';
const TIME = String.raw`(?<![\d+(])\d{1,2}(?:[:.h]\d{2})?(?!\d)\s*(?:am|pm|uhr|h)?`;
const HOURS = new RegExp(String.raw`(?:\b${DAY}[a-zäöüéá]*\b[^\n]{0,40}?${TIME}\s*(?:-|–|—|to|until|bis|à|a|tot|às)\s*${TIME})|(?:\b(?:open|opening hours|öffnungszeiten|horaires|horario|orari|openingstijden)\b[^\n]{0,60}?${TIME}\s*(?:-|–|—|to|until|bis|à|a|tot|às)\s*${TIME})`, 'i');
/** Hours in words, such as “every day but Monday, from nine until the flowers are gone”. */
const SPOKEN = /\b(?:open|geöffnet|ouvert|abierto|aperto|geopend|aberto)\b[^\n]{0,50}\b(?:every day|daily|from|until|till|bis|täglich|jusqu|tous les jours|hasta|todos los días|fino|ogni giorno|tot|dagelijks)\b[^\n]{0,40}/i;
const STREET = /\b\d{1,5}[a-z]?,?\s+(?:[A-Z][\w'’.-]+\s){1,4}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln|Drive|Dr|Boulevard|Blvd|Way|Square|Sq|Place|Pl|Court|Ct|Terrace|Quay|Row|Hill|Parade|Crescent|Market|Yard|Mews|Walk|Wharf|Gardens|Passage|Arcade)\b|\b[A-Z][\w'’.-]+\s(?:Street|Road|Avenue|Lane|Square|Quay)\s\d{1,5}[a-z]?\b|\b[A-ZÄÖÜ][\wäöüß-]*(?:straße|strasse|str\.|weg|platz|gasse|allee)\s*\d+|\b(?:rue|avenue|boulevard|via|viale|piazza|calle|plaza|rua|avenida)\s+[\wÀ-ÿ'’ ]{3,40},?\s*\d+|\b[A-Z][\w-]*(?:straat|laan|gracht|plein)\s*\d+/;
const POST = /\b[A-Z]{1,2}\d[A-Z\d]?\s\d[A-Z]{2}\b|\b[A-Z]{2}\s\d{5}(?:-\d{4})?\b/;
const TRADE = /\b(book (?:a|your|now|an)|appointment|visit us|find us|our (?:shop|salon|studio|store|workshop|kitchen)|salon|clinic|dental|dentist|restaurant|trattoria|café|cafe|bakery|barber|florist|flowers|weddings?|workshop|garage|takeaway|physio)/i;

/** Buttons nearly every website has. They say nothing about what people can do on this one. */
const EVERYWHERE = /^(?:(?:view|my|your|open|show|mein|mon|mi|il mio)\s+)?(?:menu|menü|menú|close|schließen|fermer|cerrar|chiudi|search|suche|buscar|cerca|recherche|log ?in|sign ?in|anmelden|connexion|account|konto|compte|cuenta|bag|basket|cart|warenkorb|panier|carrito|cesta|carrello|winkelwagen|winkelmand|sacola|carrinho|dark|light|theme|language|sprache|langue|skip.*)(?:\s*\(?\d{1,3}\)?)?$/i;

const about = (): string => document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() ?? '';

function nameOf(data: Thing | undefined): Fact {
  if (typeof data?.name === 'string' && data.name) return { text: data.name, source: 'data' };
  const site = document.querySelector('meta[property="og:site_name"]')?.getAttribute('content')?.trim();
  if (site) return { text: site, source: 'data' };
  const logo = [...document.querySelectorAll('[class*="logo" i], [class*="brand" i], header a')].find((el) => isSeen(el) && words(el).length > 2 && words(el).length < 40);
  const title = document.title.split(/\s[|–—·-]\s|:\s/)[0]?.trim() ?? '';
  const generic = /^(home|welcome|index|untitled)/i.test(title);
  const text = logo ? words(logo) : generic ? '' : title.slice(0, 60);
  return text ? { text, source: 'page', ...(logo ? { path: logo } : {}) } : { text: '', source: 'missing' };
}

function addressText(value: unknown): string {
  if (typeof value === 'string') return value;
  const a = (value ?? {}) as Thing;
  return [a.streetAddress, a.postalCode, a.addressLocality].filter((v) => typeof v === 'string' && v).join(', ');
}

const missing: Fact = { text: '', source: 'missing' };

/** The same fact, starting where the hours start and not where the sentence does. */
function from(pattern: RegExp, fact: Fact | null): Fact | null {
  const all = fact?.path ? ownText(fact.path) : '';
  const at = pattern.exec(all)?.index;
  return fact && at !== undefined ? { ...fact, text: short(all.slice(at)) } : fact;
}

/** The part of an address a map can work with. */
export const streetOf = (text: string): string => STREET.exec(text)?.[0] ?? text;

/** Phones, hours and addresses can run over several small elements, so their holder is asked as well. */
function firstWith(pattern: RegExp, texts: Element[]): Fact | null {
  for (const el of texts) {
    const own = ownText(el);
    const hit = pattern.exec(own);
    // A few more words help to find the place. A whole sentence about something else does not.
    if (hit) return { text: short(own.length < Math.min(90, hit[0].length + 32) ? own : hit[0]), source: 'page', path: el };
  }
  for (const el of document.querySelectorAll('li, p, dl, table, address, div')) {
    if (el.children.length > 16 || !isSeen(el)) continue;
    const all = ((el as HTMLElement).innerText ?? '').slice(0, 260);
    if (all.length > 240) continue;
    const hit = pattern.exec(all.replace(/\n+/g, ' '));
    if (hit) return { text: short(hit[0]), source: 'page', path: el };
  }
  return null;
}

export function facts(): Facts {
  const data = things();
  const types = [...new Set(data.flatMap((t) => list(t['@type']).map(String)))];
  const place = data.find((t) => list(t['@type']).some((type) => PLACE.test(String(type)))) ?? data.find((t) => t.address && (t.telephone || t.openingHours || t.openingHoursSpecification));
  const texts = textElements(1200);

  const link = [...document.querySelectorAll<HTMLAnchorElement>('a[href^="tel:"]')].find(isSeen) ?? document.querySelector<HTMLAnchorElement>('a[href^="tel:"]');
  const plain = texts.map((el) => ({ el, phone: plainPhone(el) })).find((x) => x.phone);
  let tel = '';
  let phone: Fact = missing;
  if (typeof place?.telephone === 'string' && place.telephone) {
    tel = place.telephone;
    phone = { text: link ? short(words(link)) || tel : plain ? plain.phone!.text : tel, source: 'data', ...(link ? { path: link } : plain ? { path: plain.el } : {}) };
  } else if (link) {
    tel = link.getAttribute('href')!.slice(4).trim();
    phone = { text: short(words(link)) || tel, source: 'page', path: link };
  } else if (plain) {
    tel = plain.phone!.tel;
    phone = { text: plain.phone!.text, source: 'page', path: plain.el };
  }

  const seenHours = from(HOURS, firstWith(HOURS, texts)) ?? from(SPOKEN, firstWith(SPOKEN, texts));
  const said = list(place?.openingHours).filter((v) => typeof v === 'string').join(', ');
  const hours: Fact = said || place?.openingHoursSpecification
    ? { text: said || 'given for machines', source: 'data', ...(seenHours?.path ? { path: seenHours.path } : {}) }
    : seenHours ?? missing;

  const seenAddress = firstWith(STREET, texts) ?? firstWith(POST, texts);
  const given = addressText(place?.address);
  const address: Fact = given ? { text: short(given), source: 'data', ...(seenAddress?.path ? { path: seenAddress.path } : {}) } : seenAddress ?? missing;

  const buttons = [...document.querySelectorAll('a[href], button, input[type="submit"]')]
    .filter((el) => looksLikeButton(el) && isSeen(el) && !el.closest('nav'))
    .sort((a, b) => boxOf(a).y - boxOf(b).y);
  const first = buttons.find((el) => !EVERYWHERE.test(words(el))) ?? buttons[0];
  const door = Boolean(place) || address.source !== 'missing';
  const trade = TRADE.test(document.body.innerText.slice(0, 5000));
  const local = door || (trade && (hours.source !== 'missing' || phone.source !== 'missing'));
  return {
    local,
    door,
    types,
    tel,
    name: nameOf(place),
    about: about().length >= 40 ? { text: short(about(), 150), source: 'data' } : missing,
    phone,
    hours,
    address,
    action: first ? { text: words(first), source: 'page', path: first } : missing,
  };
}

/** Half a screen is one easy move of the thumb. Everything further down has to be looked for. */
const FAR = 0.5;

/** A place people can call or visit should not make them search for how. */
export function businessFaults(): Spotted[] {
  const f = facts();
  if (!f.local) return [];
  const out: Spotted[] = [];
  const bar = document.querySelector('.quick-contact');
  const onBar = (start: string): boolean => bar?.querySelector(`a[href^="${start}"]`) !== null && bar !== null;
  const way = waysToCall()[0];
  if (f.phone.source === 'missing') out.push({ rule: 'no-phone', el: document.documentElement });
  else if (way && way.screens > FAR) out.push({ rule: 'phone-far', el: way.el, value: way.screens, data: { tel: way.tel } });
  if (f.hours.source === 'missing') {
    if (f.door) out.push({ rule: 'no-hours', el: document.documentElement });
  } else if (f.hours.path && screensTo(f.hours.path) > FAR && !onBar('#')) out.push({ rule: 'hours-far', el: f.hours.path, value: screensTo(f.hours.path) });
  if (f.door && f.address.path && screensTo(f.address.path) > FAR && !onBar('https://www.google.com/maps')) {
    const map = [...document.querySelectorAll('a[href*="/maps"], a[href*="maps."]')].some((a) => isSeen(a) && screensTo(a) <= FAR);
    if (!map) out.push({ rule: 'address-far', el: f.address.path, value: screensTo(f.address.path) });
  }
  const known = f.types.some((t) => PLACE.test(t));
  if (!known && f.name.text) out.push({ rule: 'no-local-data', el: document.documentElement });
  return out;
}

const KINDS: [RegExp, string][] = [
  [/restaurant|trattoria|osteria|ristorante|bistro|brasserie/i, 'Restaurant'],
  [/caf[eé]|coffee/i, 'CafeOrCoffeeShop'],
  [/bakery|bäckerei|boulangerie|panader/i, 'Bakery'],
  [/florist|flower|blumen|fleurs|bouquet/i, 'Florist'],
  [/bicycle|bike|cycles/i, 'BikeStore'],
  [/hair|barber|friseur|coiffeur|peluquer/i, 'HairSalon'],
  [/dentist|dental|zahnarzt/i, 'Dentist'],
  [/\bspa\b|beauty|nails?|kosmetik/i, 'BeautySalon'],
  [/garage|car repair|mot\b|autowerkstatt/i, 'AutoRepair'],
  [/hotel|guest ?house|b&b/i, 'LodgingBusiness'],
  [/gym|fitness|yoga|pilates/i, 'ExerciseGym'],
  [/plumb/i, 'Plumber'],
  [/electrician/i, 'Electrician'],
];

const CODES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const code = (day: string): string => CODES[['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(day.slice(0, 3).toLowerCase())] ?? '';
const clock = (time: string, half: string | undefined): string => {
  const [h = 0, m = 0] = time.split(/[:.]/).map(Number);
  const late = half?.toLowerCase() === 'pm' && h < 12 ? 12 : half?.toLowerCase() === 'am' && h === 12 ? -12 : 0;
  return `${String(h + late).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/** Turns "Tue to Sat, 9am to 5pm" into the short form machines expect. Anything unclear is left out. */
export function readHours(text: string): string[] {
  const out: string[] = [];
  const pattern = /\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*(?:\s*(?:-|–|—|to|until|&|and)\s*(mon|tue|wed|thu|fri|sat|sun)[a-z]*)?[\s,:]*(\d{1,2}(?:[:.]\d{2})?)\s*(am|pm)?\s*(?:-|–|—|to|until)\s*(\d{1,2}(?:[:.]\d{2})?)\s*(am|pm)?/gi;
  for (const m of text.matchAll(pattern)) {
    const from = clock(m[3]!, m[4] ?? (m[6] && Number(m[3]!.split(/[:.]/)[0]) > Number(m[5]!.split(/[:.]/)[0]) ? 'am' : m[6]));
    const to = clock(m[5]!, m[6]);
    if (from >= to && to !== '00:00') continue;
    out.push(`${code(m[1]!)}${m[2] ? `-${code(m[2])}` : ''} ${from}-${to}`);
  }
  return out;
}

/** The details of the business, written down so that maps, search engines and assistants can use them. */
export function localData(): string {
  const f = facts();
  if (!f.name.text) return '';
  const near = [document.title, words(document.querySelector('h1') ?? document.body).slice(0, 200), about(), f.name.text].join(' ');
  const kind = KINDS.find(([pattern]) => pattern.test(near))?.[1] ?? KINDS.find(([pattern]) => pattern.test(document.body.innerText.slice(0, 3000)))?.[1] ?? 'LocalBusiness';
  const hours = f.hours.path ? readHours(((f.hours.path as HTMLElement).innerText ?? '').replace(/\n+/g, ', ')) : [];
  const more = f.hours.path?.parentElement ? readHours((f.hours.path.parentElement.innerText ?? '').slice(0, 500).replace(/\n+/g, ', ')) : [];
  const lines = short((f.address.path as HTMLElement | undefined)?.innerText ?? '', 120);
  const address = lines && lines.length < f.address.text.length + 40 && !SPOKEN.test(lines) ? lines : f.address.text;
  const data = {
    '@context': 'https://schema.org',
    '@type': kind,
    name: f.name.text,
    ...(f.tel ? { telephone: f.tel } : {}),
    ...(address ? { address } : {}),
    ...(more.length || hours.length ? { openingHours: more.length > hours.length ? more : hours } : {}),
    url: pageUrl().origin + pageUrl().pathname,
  };
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 2).replace(/</g, '\\u003c')}\n</script>`;
}
