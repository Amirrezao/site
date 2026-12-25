import { describe, expect, it } from 'vitest';
import { allowed } from '../src/probe/assistant';
import { readHours } from '../src/probe/business';

describe('opening hours', () => {
  it.each([
    ['Tue to Sat, 9am to 5pm', ['Tu-Sa 09:00-17:00']],
    ['Mon-Fri 08:30 – 18:00, Sat 10-4pm', ['Mo-Fr 08:30-18:00', 'Sa 10:00-16:00']],
    ['Friday 7pm to 11.30pm', ['Fr 19:00-23:30']],
    ['Call us on 020 7946 0142', []],
    ['Open late', []],
  ])('reads “%s”', (text, hours) => expect(readHours(text)).toEqual(hours));
});

describe('who a robots.txt lets in', () => {
  const file = `User-agent: *
Disallow: /private
Allow: /private/menu

User-agent: Bingbot
User-agent: PerplexityBot
Disallow: /   # nobody from there

User-agent: Applebot
Disallow:`;
  it.each([
    ['Googlebot', '/', true],
    ['Googlebot', '/private/plans', false],
    ['Googlebot', '/private/menu', true],
    ['Bingbot', '/', false],
    ['PerplexityBot', '/shop', false],
    ['Applebot', '/private', true],
  ])('%s at %s', (reader, path, welcome) => expect(allowed(file, reader, path)).toBe(welcome));

  it('lets everybody in when there are no rules', () => expect(allowed('', 'Googlebot', '/')).toBe(true));
});
