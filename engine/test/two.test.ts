import { describe, expect, it } from 'vitest';
import { readWord, STAMPS, TABLE_CODE } from '../src/two';

const read = (word: unknown) => readWord(JSON.stringify(word));

describe('a table for two', () => {
  it('passes on where somebody points', () => {
    expect(read({ t: 'at', p: 'pin:contrast-photo', x: 0.25, y: 0.51234567 })).toEqual({ t: 'at', p: 'pin:contrast-photo', x: 0.25, y: 0.5123 });
    expect(read({ t: 'off' })).toEqual({ t: 'off' });
    expect(read({ t: 'set', k: 'input', n: 3, v: '74' })).toEqual({ t: 'set', k: 'input', n: 3, v: '74' });
    expect(read({ t: 'stamp', p: 'sheet:0', x: 0, y: 1, s: STAMPS.length - 1 })).toMatchObject({ s: STAMPS.length - 1 });
  });

  it('has no way to write to somebody', () => {
    expect(read({ t: 'say', text: 'hello' })).toBeNull();
    expect(read({ t: 'at', p: 'sheet:0', x: 0.5, y: 0.5, text: 'hello' })).toEqual({ t: 'at', p: 'sheet:0', x: 0.5, y: 0.5 });
    expect(read({ t: 'set', k: 'input', n: 1, v: 'hello there, friend' })).toBeNull();
    expect(read({ t: 'stamp', p: 'sheet:0', x: 0, y: 0, s: 99 })).toBeNull();
  });

  it('throws away what makes no sense', () => {
    for (const word of [{ t: 'at', p: '<img src=x>', x: 0, y: 0 }, { t: 'at', p: 'sheet:0', x: 7, y: 0 }, { t: 'at', p: 'sheet:0', x: '0', y: 0 }, { t: 'set', k: 'script', n: 1, v: '1' }, { t: 'set', k: 'input', n: -1, v: '1' }, null, [], 'x']) expect(read(word)).toBeNull();
    expect(readWord('{')).toBeNull();
    expect(readWord(JSON.stringify({ t: 'off', more: 'x'.repeat(400) }))).toBeNull();
  });

  it('has codes without letters that look alike', () => {
    expect(TABLE_CODE.test('abcdefgh23')).toBe(true);
    for (const code of ['abcdefgh1o', 'abcdefgh2', '../../etc/pw', 'ABCDEFGH23']) expect(TABLE_CODE.test(code)).toBe(false);
  });
});
