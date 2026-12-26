import { describe, expect, it } from 'vitest';
import { doubt, isOnPage, leansOn, prove, type Look, type Note } from '../src/index';

const item = (id: string, tag: string, text: string, look: string, h = 24) => ({ id, tag, text, look, box: { x: 0, y: 0, w: 200, h }, path: id, selector: id });

const page: Look = {
  host: 'example.com', title: 'Trattoria Lupo', description: '', language: 'en', found: [], loadSeconds: 2, phone: '', marked: '', laptop: '',
  items: [
    item('r1', 'h1', 'Welcome to our website', '40px/700 #222222 on #ffffff (15.9)'),
    item('r2', 'p', 'Pasta made by hand every morning. Lasagne €14, tiramisù €6.', '18px/400 #333333 on #ffffff (12.6)'),
    item('r3', 'p', 'Imprint', '11px/400 #bbbbbb on #ffffff (1.9)'),
    item('r4', 'button', 'Book a table', '17px/700 #ffffff on #7b2d26 (9.4)', 52),
  ],
  facts: [
    { label: 'Phone number', text: '020 7946 0142', source: 'page' },
    { label: 'Opening hours', text: '', source: 'missing' },
  ],
};

const note = (more: Partial<Note>): Note => ({ title: 'A problem', why: 'It gets in the way.', quote: '', advice: 'Change it.', area: 'clarity', weight: 2, elements: ['r1'], css: '', ...more });

describe('a note has to hold up against the page', () => {
  it('finds quotes whatever the case and the punctuation', () => {
    expect(isOnPage('welcome to our WEBSITE!', page)).toBe(true);
    expect(isOnPage('“Pasta made by hand each morning”', page)).toBe(true);
    expect(isOnPage('Award-winning pizza', page)).toBe(false);
    expect(isOnPage('…', page)).toBe(false);
  });

  it('keeps an opinion that quotes real words', () => {
    expect(doubt(note({ quote: 'Welcome to our website', why: 'It greets people and tells them nothing about the food.' }), page)).toBeNull();
  });

  it('turns down words that are not there', () => {
    expect(doubt(note({ quote: 'Best pizza in town' }), page)).toMatch(/not on the page/);
  });

  it('turns down claims that the facts contradict', () => {
    expect(doubt(note({ title: 'There is no phone number', elements: [] }), page)).toMatch(/020 7946 0142/);
    expect(doubt(note({ why: 'The page doesn’t say any prices.', elements: [] }), page)).toMatch(/€14/);
  });

  it('believes that something is missing when it really is', () => {
    expect(doubt(note({ title: 'No opening hours', why: 'People can’t tell when to come.', elements: [] }), page)).toBeNull();
  });

  it('checks claims about contrast and size against the measurements', () => {
    expect(doubt(note({ title: 'The text is too pale', elements: ['r2'] }), page)).toMatch(/12\.6 to 1/);
    expect(doubt(note({ title: 'The imprint is too pale', elements: ['r3'] }), page)).toMatch(/already found/);
    expect(doubt(note({ title: 'The text is very small', elements: ['r2'] }), page)).toMatch(/18 px/);
    expect(doubt(note({ title: 'The booking button is too small', elements: ['r4'] }), page)).toMatch(/52 px/);
  });

  it('knows the other words for pale, and does not repeat what was measured', () => {
    const lost = note({ title: 'Top buttons are hard to see', why: 'The menu icon is very dark and gets lost on the image.', quote: 'Welcome to our website', elements: [] });
    expect(doubt(lost, page)).toMatch(/15\.9 to 1/);
    expect(leansOn('Beautiful, but the buttons are difficult to see against the background.', [lost])).toBe(true);
    expect(leansOn('Beautiful, but nobody finds the prices.', [lost])).toBe(false);
    const photo = { ...page, found: ['The words get lost on the photo', 'Too many sizes of text', 'Nothing to press on the first screen'], items: [item('r1', 'p', 'The ring', '14px/400 #333333 on a picture')] };
    expect(doubt(note({ title: 'Text is hard to read on the main image', elements: ['r1'] }), photo)).toMatch(/already found/);
    expect(doubt(note({ title: 'Inconsistent text sizes', elements: ['r1'] }), photo)).toMatch(/already found/);
    expect(doubt(note({ title: 'The menu button is invisible', why: 'It is the same color as the background.', elements: ['r1'] }), photo)).toMatch(/already found/);
    expect(doubt(note({ title: 'The first screen has no way to take action', elements: ['r1'] }), photo)).toMatch(/already found/);
  });

  it('turns down a note that points at nothing', () => {
    expect(doubt(note({ title: 'Make it pop', why: 'It could be more modern.', elements: [] }), page)).toMatch(/point at anything/);
  });

  it('keeps the good ones and lists the others with a reason', () => {
    const { held, turnedDown } = prove([note({}), note({ title: 'Invented', quote: 'Since 1890' })], page);
    expect(held).toHaveLength(1);
    expect(turnedDown).toEqual([{ title: 'Invented', reason: 'It quotes “Since 1890”, and those words are not on the page.' }]);
  });
});
