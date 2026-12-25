/**
 * Who else comes along. Most pages call other companies before the visitor has pressed anything:
 * for letters, for statistics, for adverts. This sorts everything the page downloaded by who sent it.
 */
import outside from 'third-party-web/httparchive-nostats-subset';
import type { CdpLike, PageLike } from './port';
import type { Company, CompanyRole, CompanyView } from './types';
import { FAST_4G, FIRST_SCREEN, PHONE, sleep, Traffic, type Loaded } from './visit';

/** Made-up companies that belong to the made-up shops. */
export type KnownCompanies = Record<string, { name: string; role: CompanyRole }>;

const ROLES: Record<string, CompanyRole> = {
  ad: 'ads', marketing: 'ads', analytics: 'counting', social: 'social', video: 'video', 'customer-success': 'chat',
  'consent-provider': 'consent', 'tag-manager': 'tags', cdn: 'code',
};

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

const rootOf = (url: string): string => outside.getRootDomain(url) ?? hostOf(url);

function whois(url: string, known: KnownCompanies): { name: string; role: CompanyRole; house: boolean } {
  const made = known[hostOf(url)];
  if (made) return { ...made, house: false };
  const entity = outside.getEntity(url);
  if (!entity) return { name: rootOf(url), role: 'other', house: false };
  const { name, company, category } = entity as { name: string; company?: string; category?: string };
  const role = /font|typekit/i.test(name) ? 'letters' : /\bmaps?\b/i.test(name) ? 'map' : (ROLES[category ?? ''] ?? 'other');
  // Shops on a rented shelf get their own files from the landlord. He is no guest.
  return { name: (company || name).replace(/ CDN$/, ''), role, house: category === 'hosting' };
}

interface Cookie {
  domain: string;
}

/** Everybody who sent something, the heaviest first. */
export function companiesOf(files: Loaded[], page: string, blocking: string[], cookies: Cookie[], known: KnownCompanies = {}): Pick<CompanyView, 'list' | 'own'> {
  const home = rootOf(page);
  const held = new Set(blocking);
  const list = new Map<string, Company & { roots: Set<string> }>();
  const own = { bytes: 0, requests: 0, cookies: 0 };
  for (const file of files) {
    const root = rootOf(file.url);
    const who = root === home ? null : whois(file.url, known);
    if (!who || who.house) {
      own.bytes += file.bytes;
      own.requests++;
      continue;
    }
    const company = list.get(who.name) ?? { name: who.name, roles: [], bytes: 0, requests: 0, holds: false, cookies: 0, roots: new Set<string>() };
    if (!company.roles.includes(who.role)) company.roles.push(who.role);
    company.bytes += file.bytes;
    company.requests++;
    company.holds ||= held.has(file.url);
    company.roots.add(root);
    list.set(who.name, company);
  }
  for (const { domain } of cookies) {
    const root = rootOf(`https://${domain.replace(/^\./, '')}/`);
    const company = [...list.values()].find((c) => c.roots.has(root));
    if (company) company.cookies++;
    else if (root === home) own.cookies++;
  }
  return { list: [...list.values()].map(({ roots: _, ...company }) => company).sort((a, b) => b.bytes - a.bytes), own };
}

export async function cookiesOf(cdp: CdpLike): Promise<Cookie[]> {
  const answer = (await cdp.send('Network.getAllCookies').catch(() => null)) as { cookies?: Cookie[] } | null;
  return answer?.cookies ?? [];
}

/** Loads the page twice more: as it is, and with every other company kept outside. Both times the browser has seen it before, so the two can be compared. */
export async function withoutThem(page: PageLike, cdp: CdpLike, url: string, files: Loaded[]): Promise<CompanyView['alone'] | null> {
  const home = rootOf(url);
  const doors = [...new Set(files.filter((f) => rootOf(f.url) !== home && !whois(f.url, {}).house).map((f) => hostOf(f.url)))];
  if (!doors.length) return null;
  try {
    await page.setViewport(PHONE);
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await page.emulateNetworkConditions(FAST_4G);
    await page.evaluateOnNewDocument(FIRST_SCREEN);
    const time = async (): Promise<number> => {
      await page.goto(url, { waitUntil: 'load', timeout: 20_000 });
      await sleep(600);
      return Number(await page.evaluate('window.__firstScreen ? window.__firstScreen() : 0')) / 1000;
    };
    const together = await time();
    await cdp.send('Network.setBlockedURLs', { urls: doors.map((host) => `*://${host}/*`) });
    const traffic = await Traffic.attach(page);
    const main = await time();
    const bytes = traffic.list().filter((f) => !doors.includes(hostOf(f.url))).reduce((sum, f) => sum + f.bytes, 0);
    return main > 0 && together > 0 ? { together, main, bytes } : null;
  } catch {
    return null;
  } finally {
    await cdp.send('Network.setBlockedURLs', { urls: [] }).catch(() => undefined);
  }
}
