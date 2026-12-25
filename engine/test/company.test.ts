import { describe, expect, it } from 'vitest';
import { companiesOf } from '../src/company';
import type { Loaded } from '../src/visit';

const file = (url: string, bytes: number): Loaded => ({ url, bytes, type: 'Script', mime: 'text/javascript', status: 200, packed: true, requestId: url });

describe('who comes along', () => {
  const files = [
    file('https://www.bakery.co.uk/', 9_000),
    file('https://img.bakery.co.uk/bread.jpg', 90_000),
    file('https://www.google-analytics.com/analytics.js', 20_000),
    file('https://fonts.gstatic.com/s/inter.woff2', 30_000),
    file('https://connect.facebook.net/en_US/fbevents.js', 80_000),
    file('https://widget.unheard-of.io/a.js', 5_000),
    file('https://static.wixstatic.com/media/bread.png', 40_000),
  ];

  it('puts everything one company sends under one name', () => {
    const { list, own } = companiesOf(files, 'https://www.bakery.co.uk/', ['https://connect.facebook.net/en_US/fbevents.js'], [{ domain: '.facebook.net' }, { domain: 'www.bakery.co.uk' }]);
    expect(list.map((c) => c.name)).toEqual(['Facebook', 'Google', 'unheard-of.io']);
    expect(list[0]).toMatchObject({ roles: ['social'], holds: true, cookies: 1 });
    expect(list[1]).toMatchObject({ roles: ['counting', 'letters'], bytes: 50_000, requests: 2, holds: false });
    // Files from the landlord of the website are the website’s own.
    expect(own).toEqual({ bytes: 139_000, requests: 3, cookies: 1 });
  });

  it('says so when a page comes alone', () => {
    expect(companiesOf(files.slice(0, 2), 'https://www.bakery.co.uk/', [], []).list).toEqual([]);
  });
});
