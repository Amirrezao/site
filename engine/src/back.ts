/**
 * The same address in another year. An archive keeps copies of most websites, and this measures one
 * of them. Nothing is repaired, and loading times are left out: an archive has a pace of its own.
 */
import type { Host } from './port';
import type { EarlierView } from './types';
import { ask, dress, open, PHONE, shoot, Traffic } from './visit';

/** How far down the old page the picture goes. */
const DEPTH = 1700;

export interface LookBack {
  /** The day the copy was made. */
  date: string;
  /** The address of the copy for people. Empty for a page that never was in an archive. */
  source: string;
  /** Files that belong to the archive and not to the page. */
  foreign?: RegExp;
  patience?: number;
}

export async function lookBack(url: string, host: Host, { date, source, foreign, patience = 30_000 }: LookBack): Promise<EarlierView> {
  const browser = await host.launch();
  try {
    const page = await browser.newPage();
    await dress(page);
    const traffic = await Traffic.attach(page);
    await open(page, url, patience);
    await ask(page, 'setAsideBanners');
    await ask(page, 'wake', 2600);
    const { height } = await ask(page, 'size');
    const seen = await ask(page, 'glance');
    const errands = await ask(page, 'errands');
    const tall = Math.min(height, DEPTH);
    const src = await host.save('earlier.webp', 'image/webp', await shoot(page, PHONE.width, tall));
    return {
      date,
      source,
      shot: { src, width: PHONE.width, height: tall },
      bytes: traffic.list().filter((f) => !foreign?.test(f.url)).reduce((sum, f) => sum + f.bytes, 0),
      ...seen,
      errands,
    };
  } finally {
    await browser.close().catch(() => undefined);
  }
}
