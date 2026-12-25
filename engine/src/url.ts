import { ReviewError } from './port';

/** Endings that never belong to a public website. */
const PRIVATE = /\.(local|localhost|internal|intranet|lan|home|corp|private|test|example|invalid|onion|arpa)$/i;
const TRACKING = /^(utm_\w+|fbclid|gclid|dclid|msclkid|mc_[ce]id|igshid|yclid|_hs\w+|ref|ref_src)$/i;

/**
 * Reads what a visitor typed and returns a public web address, or explains why it is not one.
 * The browser that opens it runs in the cloud, but it should still only ever see public pages.
 */
export function readLink(input: string): URL {
  const typed = input.trim().replace(/^["'<(]+|[)>"']+$/g, '');
  if (!typed || typed.length > 2000 || /\s/.test(typed)) throw new ReviewError('bad-link');
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(typed) && !/^[\w.-]+:\d+/.test(typed) ? typed : `https://${typed}`);
  } catch {
    throw new ReviewError('bad-link');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new ReviewError('bad-link');
  if (url.username || url.password) throw new ReviewError('private-link');
  if (url.port && url.port !== '80' && url.port !== '443') throw new ReviewError('private-link');
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (host.startsWith('[') || /^[\d.]+$/.test(host) || /^0x/i.test(host)) throw new ReviewError('private-link');
  if (host === 'localhost' || PRIVATE.test(host)) throw new ReviewError('private-link');
  if (!/^[a-z\d-]+(\.[a-z\d-]+)+$/.test(host) || !/\.([a-z]{2,}|xn--[a-z\d-]+)$/.test(host)) throw new ReviewError('bad-link');
  url.hostname = host;
  url.hash = '';
  for (const name of [...url.searchParams.keys()]) if (TRACKING.test(name)) url.searchParams.delete(name);
  return url;
}

/** Two links that lead to the same page share one key. */
export function linkKey(url: URL): string {
  const path = url.pathname.replace(/\/(index\.html?)?$/, '') || '/';
  const query = [...url.searchParams].sort().map(([k, v]) => `${k}=${v}`).join('&');
  return `${url.hostname.replace(/^www\./, '')}${path}${query ? `?${query}` : ''}`;
}
