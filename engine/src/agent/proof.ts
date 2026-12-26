import type { Look, Note } from './critic';

/** A note that did not hold up, and why. */
export interface TurnedDown {
  title: string;
  reason: string;
}

const plain = (text: string): string => text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Words like "there is no" or "doesn't say", close to the thing that is supposed to be missing. */
const lacks = (thing: string): RegExp =>
  new RegExp(`\\b(?:no|missing|without|nowhere|lacks?|(?:doesn|isn|aren)[’']?t (?:say|show|have|give|mention|list|any|a|an)|not (?:say|show|have|give|mention|list))\\b[^.!?]{0,48}\\b(?:${thing})\\b|\\b(?:${thing})\\b[^.!?]{0,30}\\b(?:is|are) (?:missing|nowhere|not (?:there|shown|listed|given))\\b`, 'i');

const FACTS: { label: string; thing: string; name: string }[] = [
  { label: 'Phone number', thing: 'phone|phone number|telephone', name: 'phone number' },
  { label: 'Opening hours', thing: 'opening hours|opening times|hours', name: 'opening hours' },
  { label: 'Address', thing: 'address|location', name: 'address' },
];

const PRICE = /(?:[$€£¥₹]|\b(?:usd|eur|gbp|chf)\b)\s?\d[\d.,]*|\b\d[\d.,]*\s?(?:€|£|kr\b|zł|chf\b)/i;

// The model has many words for one thing, and "hard to see against the photo" is as much about contrast as "pale".
const PALE = /\b(?:contrast|invisible|same colou?r as|pale|faint|washed[- ]out|(?:too|very) (?:light|dark)|blends? in(?:to)?|fades? (?:away|into)|(?:hard|difficult) to (?:see|make out)|(?:gets?|are|is) lost (?:on|in|against)|(?:hard|difficult) to read (?:on|against|over)|(?:see|read) against)\b/i;
const SIZES = /\b(?:many|different|inconsistent|mixed|vary|varying|various)\b[^.!?]{0,24}\bsizes?\b|\bsizes?\b[^.!?]{0,24}\b(?:vary|varies|inconsistent|differ)\b/i;
const NO_START = /\bfirst screen\b[^.!?]{0,40}\b(?:no (?:button|way|link|clear)|nothing|without)\b|\b(?:no (?:button|way|link)|nothing)\b[^.!?]{0,60}\b(?:first screen|when they (?:arrive|land)|right away|immediately)\b/i;
const SMALL = /\b(?:tiny|too small|small (?:text|print|letters|type|font)|(?:text|letters|type|font) (?:is|are) (?:very )?small)\b/i;
const THIN = /\bbuttons?\b[^.!?]{0,40}\b(?:tiny|too small|small|thin)\b|\b(?:tiny|small|thin) buttons?\b/i;

interface Looks {
  size: number;
  contrast: number;
  height: number;
  tag: string;
}

/** The outline carries its measurements as text for the model. Here they become numbers again. */
function looksOf(note: Note, page: Look): Looks[] {
  const pointed = note.elements.map((id) => page.items.find((i) => i.id === id)).filter((i) => i !== undefined);
  // Without an id, the quote says what is meant.
  const meant = plain(note.quote);
  return (pointed.length || !meant ? pointed : page.items.filter((i) => plain(i.text).includes(meant)))
    .map((i) => {
      const [, size, contrast] = /^(\d+)px\/\S+ \S+ on \S+ \(([\d.]+)\)/.exec(i.look) ?? [];
      return { size: Number(size ?? NaN), contrast: Number(contrast ?? NaN), height: i.box.h, tag: i.tag };
    });
}

/** True when the words are on the page. One wrong word in a longer quote is forgiven. */
export function isOnPage(quote: string, page: Look): boolean {
  const wanted = plain(quote);
  if (!wanted) return false;
  const texts = [page.title, page.description, ...page.items.map((i) => i.text)].map(plain);
  if (texts.some((t) => t.includes(wanted)) || texts.join(' ').includes(wanted)) return true;
  const words = wanted.split(' ');
  if (words.length < 4) return false;
  return texts.some((t) => {
    const here = new Set(t.split(' '));
    return words.filter((w) => here.has(w)).length >= words.length - 1;
  });
}

/**
 * Holds a note against the page. It has to point at something, its quotes have to be real,
 * and it may not contradict what was measured. Returns the reason for turning it down, or null.
 */
export function doubt(note: Note, page: Look): string | null {
  const said = `${note.title}. ${note.why}`;
  if (note.quote && !isOnPage(note.quote, page)) return `It quotes “${note.quote}”, and those words are not on the page.`;

  for (const { label, thing, name } of FACTS) {
    const fact = page.facts.find((f) => f.label === label);
    if (fact && fact.source !== 'missing' && lacks(thing).test(said)) return `It says that the ${name} ${name.endsWith('s') ? 'are' : 'is'} missing. The page says “${fact.text}”.`;
  }
  if (lacks('prices?|costs?').test(said)) {
    const price = page.items.map((i) => PRICE.exec(i.text)?.[0]).find(Boolean);
    if (price) return `It says that there are no prices. The page says “${price}”.`;
  }

  if (SIZES.test(said) && page.found.some((f) => /sizes of text/i.test(f))) return 'The measurements had already found this.';

  if (NO_START.test(said) && page.found.some((f) => /press on the first screen/i.test(f))) return 'The measurements had already found this.';

  const looks = looksOf(note, page);
  const inks = looks.map((l) => l.contrast).filter((c) => !Number.isNaN(c));
  if (PALE.test(said) && inks.length) {
    const lowest = Math.min(...inks);
    if (lowest >= 7) return `It calls the words pale. Their contrast is ${lowest.toFixed(1)} to 1, and 4.5 is enough.`;
    if (lowest < 4.5) return 'The measurements had already found this.';
  } else if (PALE.test(said) && page.found.some((f) => /lost on the photo/i.test(f))) return 'The measurements had already found this.';
  const buttons = looks.filter((l) => l.tag === 'button');
  if (THIN.test(said) && buttons.length) {
    const lowest = Math.min(...buttons.map((b) => b.height));
    if (lowest >= 44) return `It calls the button small. It is ${Math.round(lowest)} px tall, and a fingertip needs 44.`;
    if (lowest < 40) return 'The measurements had already found this.';
  } else if (SMALL.test(said)) {
    const sizes = looks.filter((l) => l.tag !== 'button').map((l) => l.size).filter((s) => !Number.isNaN(s));
    if (sizes.length && Math.min(...sizes) >= 16) return `It calls the text small. It is ${Math.min(...sizes)} px, which is a good size for a phone.`;
    if (sizes.length && Math.min(...sizes) < 14) return 'The measurements had already found this.';
  }

  const about = note.elements.length || note.quote || /\b(?:no|not|missing|without|nowhere|lacks?|can[’']?t)\b/i.test(said);
  return about ? null : 'It does not point at anything on this page.';
}

/** True when a summary leans on something that a turned-down note claimed. Then nobody should read it. */
export const leansOn = (summary: string, dropped: Note[]): boolean =>
  [PALE, SMALL, THIN, SIZES].some((claim) => claim.test(summary) && dropped.some((n) => claim.test(`${n.title}. ${n.why}`)));

/** Splits the notes into the ones that hold up and the ones that don't. */
export function prove(notes: Note[], page: Look): { held: Note[]; turnedDown: TurnedDown[] } {
  const held: Note[] = [];
  const turnedDown: TurnedDown[] = [];
  for (const note of notes) {
    const reason = doubt(note, page);
    if (reason) turnedDown.push({ title: note.title, reason });
    else held.push(note);
  }
  return { held, turnedDown };
}
