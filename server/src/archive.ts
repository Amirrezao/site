/** Finds an old copy of a page in the Wayback Machine of the Internet Archive. */
type Ask = (url: string, init?: RequestInit) => Promise<Response>;

export interface OldCopy {
  /** The day the copy was made, like 2016-03-28. */
  date: string;
  /** The copy without the bar of the archive, for the browser. */
  open: string;
  /** The copy the way people should see it, for a link. */
  source: string;
}

const YEAR = 365.25 * 24 * 3_600_000;
/** Everything the archive adds to a page by itself. */
export const ARCHIVE_FILES = /^https?:\/\/(web-static\.archive\.org|archive\.org|web\.archive\.org\/(_static|static|js|css|images)\/)/;

const digits = (time: number): string => new Date(time).toISOString().replace(/\D/g, '').slice(0, 14);

async function read(ask: Ask, address: string): Promise<unknown> {
  const answer = await ask(address, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
  return answer.ok ? await answer.json().catch(() => null) : null;
}

/** The copy closest to ten years ago. A page that is younger gets its oldest one, unless that is from the last two years. */
export async function findCopy(url: string, ask: Ask = fetch, now = Date.now()): Promise<OldCopy | null> {
  const { host, pathname } = new URL(url);
  const address = `${host}${pathname}`;
  const goal = digits(now - 10 * YEAR);
  let stamp = '';
  let original = '';
  // The list of all copies is the better source. The simple question sometimes says no for pages that are there.
  const list = await read(ask, `https://web.archive.org/cdx/search/cdx?${new URLSearchParams([['url', address], ['output', 'json'], ['limit', '1'], ['filter', 'statuscode:200'], ['filter', 'mimetype:text/html'], ['fl', 'timestamp,original'], ['closest', goal], ['sort', 'closest']])}`).catch(() => null) as string[][] | null;
  if (Array.isArray(list?.[1])) [stamp = '', original = ''] = list[1];
  else {
    const near = await read(ask, `https://archive.org/wayback/available?${new URLSearchParams({ url: address, timestamp: goal })}`).catch(() => null) as { archived_snapshots?: { closest?: { available?: boolean; timestamp?: string; status?: string } } } | null;
    const closest = near?.archived_snapshots?.closest;
    if (closest?.available && closest.status === '200') [stamp, original] = [closest.timestamp ?? '', url];
  }
  if (!/^\d{14}$/.test(stamp) || !/^https?:\/\//.test(original) || new URL(original).hostname.replace(/^www\./, '') !== new URL(url).hostname.replace(/^www\./, '')) return null;
  // Old lists name the door of every address, although everybody uses the same one.
  original = original.replace(/^(http:\/\/[^/]+):80(?=\/|$)/, '$1').replace(/^(https:\/\/[^/]+):443(?=\/|$)/, '$1');
  const date = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`;
  if (now - Date.parse(date) < 2 * YEAR) return null;
  return { date, open: `https://web.archive.org/web/${stamp}if_/${original}`, source: `https://web.archive.org/web/${stamp}/${original}` };
}
