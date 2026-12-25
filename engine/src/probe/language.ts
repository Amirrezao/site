/** Which language the words on a page are really in, and whether the page says so. */
import { words } from './dom';

/** Alphabets that belong to one language, or nearly so. */
const SCRIPTS: [string, RegExp][] = [
  ['fa', /[پچژگ]/g],
  ['ar', /\p{Script=Arabic}/gu],
  ['he', /\p{Script=Hebrew}/gu],
  ['el', /\p{Script=Greek}/gu],
  ['th', /\p{Script=Thai}/gu],
  ['ko', /\p{Script=Hangul}/gu],
  ['ja', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu],
  ['zh', /\p{Script=Han}/gu],
  ['uk', /[іїєґ]/gi],
  ['ru', /\p{Script=Cyrillic}/gu],
  ['hi', /\p{Script=Devanagari}/gu],
];

/** Small words nobody can write a page without. */
const SMALL: [string, RegExp][] = [
  ['en', /\b(the|and|with|your|our|for|from|you|are|this)\b/g],
  ['de', /\b(und|der|die|das|mit|wir|für|ist|nicht|ein)\b/g],
  ['fr', /\b(les|des|une|nous|vous|avec|pour|dans|est|sur)\b/g],
  ['es', /\b(los|las|una|con|para|nuestra|del|por|más|sus)\b/g],
  ['it', /\b(gli|una|con|per|nostra|sono|della|dal|più|che)\b/g],
  ['nl', /\b(het|een|van|voor|onze|wij|met|niet|zijn|bij)\b/g],
  ['pt', /\b(uma|com|para|nossa|você|são|dos|não|mais|seu)\b/g],
  ['tr', /\b(ve|bir|için|ile|daha|çok|bizim|olan)\b/g],
  ['sv', /\b(och|det|att|som|för|med|vår|är|inte)\b/g],
  ['pl', /\b(oraz|jest|dla|nie|nasz|się|przez|jak)\b/g],
];

/** The language of some text. `sure` is false when it could be another one just as well. */
export function languageOf(text: string): { code: string; sure: boolean } {
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  if (letters < 40) return { code: '', sure: false };
  for (const [code, pattern] of SCRIPTS) {
    const share = (text.match(pattern) ?? []).length / letters;
    if (share > (code === 'fa' || code === 'uk' ? 0.012 : 0.3)) return { code, sure: letters > 120 };
  }
  const small = text.toLowerCase();
  const votes = SMALL.map(([code, pattern]) => ({ code, n: (small.match(pattern) ?? []).length })).sort((a, b) => b.n - a.n);
  const [best, next] = votes;
  if (!best || best.n < 4) return { code: '', sure: false };
  return { code: best.code, sure: best.n >= 8 && best.n > (next?.n ?? 0) * 2 };
}

export const guessLanguage = (): string => languageOf(words(document.body).slice(0, 6000)).code || 'en';

/** The language the page claims, when its words are clearly in another one. */
export function wrongLanguage(): { said: string; found: string } | null {
  const said = (document.documentElement.lang || '').trim().toLowerCase();
  if (!said) return null;
  const { code, sure } = languageOf(words(document.body).slice(0, 6000));
  // Norwegian and Danish share too many small words with Swedish, and Belarusian shares letters with Ukrainian.
  if (!sure || said.startsWith(code) || (code === 'sv' && /^(n[bno]|da)/.test(said)) || (/^(ru|uk)$/.test(code) && /^(be|bg|sr|mk|kk|ru|uk)/.test(said)) || (code === 'ar' && /^(fa|ur|ps|ku)/.test(said)) || (code === 'fa' && /^(ur|ps|ku|ug)/.test(said)) || (code === 'hi' && /^(mr|ne)/.test(said))) return null;
  return { said, found: code };
}
