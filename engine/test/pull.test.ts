import { describe, expect, it } from 'vitest';
import { apart, seenBy } from '../src/probe/eyes';
import { languageOf } from '../src/probe/language';
import { barHtml } from '../src/probe/bar';
import { barWords } from '../src/probe/reach';
import { streetOf } from '../src/probe/business';
import { longer } from '../src/probe/stretch';
import { walked } from '../src/review';
import type { Errand } from '../src/types';

const letters = (text: string): number => (text.match(/\p{L}|ـ/gu) ?? []).length;

describe('pulling at words', () => {
  it.each([10, 20, 30, 60, 100])('makes them %i% longer, not more and not less', (by) => {
    const text = 'Cut this morning, at your door by noon. We choose the flowers and wrap them.';
    expect(Math.abs(letters(longer(text, by / 100)) - letters(text) * (1 + by / 100))).toBeLessThanOrEqual(1);
  });
  it('repeats letters inside a word, so it stays one word', () => {
    expect(longer('Order a bouquet', 0.4).split(' ')).toHaveLength(3);
    expect(longer('Order', 0.4)).toBe('Ordeeer');
  });
  it('leaves prices and phone numbers alone', () => {
    expect(longer('12.50', 1)).toBe('12.50');
    expect(longer('+31 20 555 0148', 1)).toBe('+31 20 555 0148');
  });
  it('draws Persian words out the way a scribe would', () => {
    const pulled = longer('سفارش گل', 0.5);
    expect(pulled).toContain('ـ');
    expect(pulled.replaceAll('ـ', '')).toBe('سفارش گل');
    // Nothing can be drawn out after a letter that never joins the next one.
    expect(pulled).not.toMatch(/[ارزوذد]ـ/);
  });
});

describe('the language of a page', () => {
  it.each([
    ['en', 'We tie every bouquet by hand on the morning it leaves the shop, with whatever is best at the market that day, and you can see it from the street.'],
    ['de', 'Wir binden jeden Strauß von Hand und liefern ihn am selben Tag. Der Laden ist klein, aber die Auswahl ist groß, und das Team hilft dir mit Rat und Tat.'],
    ['fa', 'هر دسته‌گل را همان صبح با دست می‌بندیم و همان روز به در خانه‌ی شما می‌رسانیم. هرچه در بازار تازه‌تر باشد، همان را انتخاب می‌کنیم و کارت را هم با دست می‌نویسیم.'],
    ['ar', 'نربط كل باقة باليد في صباح اليوم نفسه ونوصلها إلى باب بيتك. نختار أجمل ما في السوق ونكتب البطاقة بخط اليد، ثم ندق الجرس ونترك لك الورود.'],
  ])('knows %s', (code, text) => expect(languageOf(text).code).toBe(code));
  it('is not sure about a few words', () => expect(languageOf('Fern & Fold').sure).toBe(false));
});

describe('other eyes', () => {
  it('turns this orange and this green into one colour', () => {
    const [orange, green] = [[224, 83, 31, 1], [108, 158, 0, 1]] as const;
    expect(apart([...orange], [...green])).toBeGreaterThan(20);
    expect(apart(seenBy('deutan', [...orange]), seenBy('deutan', [...green]))).toBeLessThan(2);
  });
  it('leaves black and white as they are', () => {
    for (const c of [0, 255]) expect(seenBy('protan', [c, c, c, 1]).slice(0, 3).every((v) => Math.abs(v - c) < 1.5)).toBe(true);
  });
});

describe('errands', () => {
  const errand = (more: Partial<Errand>): Errand => ({ name: 'call', found: 'here', text: '', screens: 0, taps: 0, byHand: false, box: null, ...more });
  it.each([
    [errand({ screens: 2.4, byHand: true }), '2.4 screens down'],
    [errand({ taps: 1 }), '1 tap'],
    [errand({ byHand: true }), 'in view'],
    [errand({ found: 'elsewhere', taps: 2 }), '2 taps, then another page'],
    [errand({ found: 'nowhere' }), 'not on this page'],
  ])('says it in a few words', (one, text) => expect(walked(one)).toBe(text));
  it('speaks the language of the page on the bar', () => {
    expect(barWords('de-AT')[0]).toBe('Anrufen');
    expect(barWords('fa')[1]).toBe('ساعت کار');
    expect(barWords('xx')[2]).toBe('Directions');
  });
  it('never lets words from the page become markup', () => {
    expect(barHtml([{ rule: 'phone-far', text: '<b>Call</b>', href: 'tel:1"><script>' }])).not.toMatch(/<b>|<script>/);
  });
  it('gives a map only the street', () => {
    expect(streetOf('Canal Street 41, open every day')).toBe('Canal Street 41');
    expect(streetOf('14 Tanner’s Yard, next to the old market')).toBe('14 Tanner’s Yard');
  });
});
