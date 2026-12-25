import { beforeAll, describe, expect, it, vi } from 'vitest';

let sharedLink: (search: string) => string;
beforeAll(async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  ({ sharedLink } = await import('../src/parts/along'));
});

describe('a link from another app', () => {
  it('is found wherever the phone has put it', () => {
    expect(sharedLink('?title=&text=&url=https%3A%2F%2Flupo.example%2F')).toBe('https://lupo.example/');
    expect(sharedLink(`?title=Lupo&text=${encodeURIComponent('Have a look: https://lupo.example/menu?day=1.')}`)).toBe('https://lupo.example/menu?day=1');
    expect(sharedLink(`?title=${encodeURIComponent('Lupo (https://lupo.example)')}`)).toBe('https://lupo.example');
  });

  it('is only ever a web address', () => {
    expect(sharedLink('?text=no+link+in+here')).toBe('');
    expect(sharedLink(`?url=${encodeURIComponent('javascript:alert(1)')}`)).toBe('');
    expect(sharedLink('')).toBe('');
  });
});
