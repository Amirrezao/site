import { ownText } from './dom';

const PHONE = /(?:\+|\(\+?|\b)\d[\d\s().\-–/]{7,18}\d\b/g;

/** Finds a phone number that is only text, so a visitor on a phone cannot tap it. */
export function plainPhone(el: Element): { text: string; tel: string } | null {
  if (el.closest('a[href]')) return null;
  const text = ownText(el);
  for (const match of text.matchAll(PHONE)) {
    const raw = match[0].trim();
    // In +31 (0)20 the zero is only for people who call from the same country.
    const digits = (/^\(?\+/.test(raw) ? raw.replace(/\(0\)/, '') : raw).replace(/\D/g, '');
    if (digits.length < 9 || digits.length > 15) continue;
    if (/^(19|20)\d{2}\D/.test(raw) || /\d{1,2}[./]\d{1,2}[./]\d{2,4}/.test(raw)) continue;
    const near = text.slice(Math.max(0, (match.index ?? 0) - 24), match.index ?? 0);
    const called = /tel|phone|call|ring|mobile|cell|whats|fax|☎|✆/i.test(near);
    if (!called && !/^(\+|0|\()/.test(raw)) continue;
    return { text: raw, tel: (raw.startsWith('+') || raw.startsWith('(+') ? '+' : '') + digits };
  }
  return null;
}
