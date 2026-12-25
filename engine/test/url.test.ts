import { describe, expect, it } from 'vitest';
import { ReviewError } from '../src/port';
import { linkKey, placeOf, readLink } from '../src/url';
import { otherAddress } from '../src/visit';

const reasonFor = (link: string): string => {
  try {
    readLink(link);
    return 'accepted';
  } catch (error) {
    return (error as ReviewError).reason;
  }
};

describe('reading a link', () => {
  it('accepts what people really type', () => {
    expect(readLink('yourshop.com').href).toBe('https://yourshop.com/');
    expect(readLink('  www.yourshop.co.uk/menu ').href).toBe('https://www.yourshop.co.uk/menu');
    expect(readLink('http://yourshop.com').href).toBe('http://yourshop.com/');
    expect(readLink('<https://yourshop.com/>').href).toBe('https://yourshop.com/');
    expect(readLink('HTTPS://YourShop.COM/About').href).toBe('https://yourshop.com/About');
    expect(readLink('café-lune.fr').hostname).toBe('xn--caf-lune-d1a.fr');
  });

  it.each([
    'localhost', 'http://localhost:3000', 'http://127.0.0.1/', 'http://10.0.0.8/', 'http://[::1]/', 'http://2130706433/',
    'http://0x7f000001/', 'printer.local', 'wiki.internal', 'http://admin:secret@yourshop.com/', 'https://yourshop.com:8443/',
    'http://metadata.google.internal/', 'http://127.1/',
  ])('refuses %s, because it is not a public page', (link) => expect(reasonFor(link)).toBe('private-link'));

  it.each(['', 'hello', 'two words.com', 'javascript:alert(1)', 'file:///etc/passwd', 'ftp://yourshop.com', 'https://', '.com', 'a'.repeat(2100)])(
    'refuses "%s", because it is not a web address',
    (link) => expect(reasonFor(link)).toBe('bad-link'),
  );

  it('gives two links to the same page the same key', () => {
    const key = (link: string): string => linkKey(readLink(link));
    expect(key('https://www.yourshop.com/')).toBe(key('yourshop.com'));
    expect(key('yourshop.com/index.html')).toBe(key('http://yourshop.com'));
    expect(key('yourshop.com/?utm_source=x&fbclid=y')).toBe(key('yourshop.com'));
    expect(key('yourshop.com/?b=2&a=1')).toBe(key('yourshop.com/?a=1&b=2'));
    expect(key('yourshop.com/menu')).not.toBe(key('yourshop.com'));
  });
});

describe('the name of a page', () => {
  it('is the website, and the folder when the page lives in one', () => {
    expect(placeOf('https://www.yourshop.com/')).toBe('yourshop.com');
    expect(placeOf('https://yourshop.com/index.html?ref=mail#top')).toBe('yourshop.com');
    expect(placeOf('https://somebody.github.io/tide-tea/')).toBe('somebody.github.io/tide-tea');
    expect(placeOf('https://yourshop.com/caf%C3%A9')).toBe('yourshop.com/café');
    expect(placeOf('https://yourshop.com/50%')).toBe('yourshop.com/50%');
  });

  it('stays short enough to stand above a report', () => {
    expect(placeOf('https://yourshop.com/clothes/shoes/for-the-winter/warm-boots')).toBe('yourshop.com/…/warm-boots');
    expect(placeOf('https://yourshop.com/warm-boots-with-a-very-long-name-that-goes-on')).toBe('yourshop.com');
  });
});

describe('an address that does not answer', () => {
  it('is tried with www in front, then without https, and then no more', () => {
    expect(otherAddress('https://yourshop.com/a', 'net::ERR_NAME_NOT_RESOLVED')).toBe('https://www.yourshop.com/a');
    expect(otherAddress('https://www.yourshop.com/a', 'net::ERR_NAME_NOT_RESOLVED')).toBeNull();
    expect(otherAddress('https://yourshop.com/a', 'net::ERR_CONNECTION_REFUSED')).toBe('http://yourshop.com/a');
    expect(otherAddress('http://yourshop.com/a', 'net::ERR_CONNECTION_REFUSED')).toBeNull();
  });
});
