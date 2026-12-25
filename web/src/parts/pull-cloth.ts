/**
 * Two cards with the same words. One was cut to fit exactly, the other was sewn with some room.
 * Visitors pull at both, and the engine that reviews whole pages looks for the tears.
 */
import { longer, look } from '@site/engine/stretch';
import { h } from './dom';
import { count } from './format';
import '../styles/pull-cloth.css';

interface Words {
  name: string;
  lang: string;
  rtl?: boolean;
  /** The badge, the headline, three links, the line with the price and the button. */
  text: [string, string, string, string, string, string, string];
}

const ENGLISH: Words = { name: 'English', lang: 'en', text: ['Open until 6', 'Cut this morning', 'Bouquets', 'Weddings', 'Visit us', 'Small bouquet', 'Order now'] };
const LANGUAGES: Words[] = [
  ENGLISH,
  { name: 'German', lang: 'de', text: ['Geöffnet bis 18 Uhr', 'Heute Morgen geschnitten', 'Blumensträuße', 'Hochzeiten', 'So finden Sie uns', 'Kleiner Blumenstrauß', 'Jetzt bestellen'] },
  { name: 'Finnish', lang: 'fi', text: ['Avoinna kello 18 asti', 'Leikattu tänä aamuna', 'Kukkakimput', 'Hääkukat', 'Tule käymään', 'Pieni kukkakimppu', 'Tilaa'] },
  { name: 'Persian', lang: 'fa', rtl: true, text: ['باز تا ساعت ۱۸', 'چیده‌شده در صبح امروز', 'دسته‌گل‌ها', 'گل عروسی', 'به ما سر بزنید', 'دسته‌گل کوچک', 'همین حالا سفارش دهید'] },
];

/** Languages a browser may know. It fetches them once and then translates without asking anybody. */
const MORE: [string, string][] = [['ar', 'Arabic'], ['zh', 'Chinese'], ['nl', 'Dutch'], ['fr', 'French'], ['el', 'Greek'], ['hi', 'Hindi'], ['it', 'Italian'], ['ja', 'Japanese'], ['pl', 'Polish'], ['pt', 'Portuguese'], ['es', 'Spanish'], ['tr', 'Turkish'], ['uk', 'Ukrainian']];

interface Translating {
  availability(pair: object): Promise<string>;
  create(options: object): Promise<{ translate(text: string): Promise<string>; destroy?(): void }>;
}
const translating = (globalThis as { Translator?: Translating }).Translator;

const letters = (text: string[]): number => text.join('').length;

class Card {
  private readonly spots = Array.from({ length: 7 }, () => h('span', {}));
  readonly body: HTMLElement;
  private readonly tears = h('div', { class: 'tears', 'aria-hidden': 'true' });
  private readonly told = h('p', { class: 'card-told' });
  readonly el: HTMLElement;

  constructor(kind: 'tight' | 'roomy', name: string) {
    const [badge, title, one, two, three, item, order] = this.spots as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    this.body = h('div', { class: 'shop-card' },
      h('p', { class: 'card-badge' }, badge),
      h('p', { class: 'card-title' }, title),
      h('p', { class: 'card-links' }, one, two, three),
      h('p', { class: 'card-price' }, item, h('b', {}, '£24')),
      h('p', { class: 'card-order' }, order));
    this.el = h('figure', { class: `pull-card is-${kind}` }, h('figcaption', {}, name), h('div', { class: 'card-holder' }, this.body, this.tears), this.told);
  }

  /** Puts the words in, pulls, and counts what tore. */
  set({ lang, rtl, text }: Words, words: number, size: number): number {
    this.body.lang = lang;
    this.body.dir = rtl ? 'rtl' : 'ltr';
    this.body.style.setProperty('--letters', String(size / 100));
    for (const [i, spot] of this.spots.entries()) spot.textContent = longer(text[i]!, words / 100);
    const from = this.body.getBoundingClientRect();
    const torn = new Map(look(this.body).map(({ el }) => [el.closest('p')!, el]));
    this.tears.replaceChildren(...[...torn.keys()].map((el) => {
      const r = el.getBoundingClientRect();
      return h('i', { style: `left:${r.left - from.left - 4}px;top:${r.top - from.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px` });
    }));
    this.el.classList.toggle('is-torn', torn.size > 0);
    this.told.textContent = torn.size ? `Torn in ${count(torn.size, 'place')}` : 'Nothing tears';
    return torn.size;
  }
}

export function mountPull(room: HTMLElement): void {
  const tight = new Card('tight', 'Cut to fit exactly');
  const roomy = new Card('roomy', 'Sewn with some room');
  let words = ENGLISH;

  const slider = (id: string, label: string, min: number, max: number): { el: HTMLElement; input: HTMLInputElement; out: HTMLElement } => {
    const out = h('output', { for: id });
    const input = h('input', { type: 'range', class: 'tape-range', id, min, max, step: 5, value: min });
    return { el: h('div', { class: 'pull-slider' }, h('label', { for: id }, label), out, input), input, out };
  };
  const long = slider('pull-words', 'Longer words', 0, 100);
  const large = slider('pull-letters', 'Larger letters', 100, 200);

  const update = (): void => {
    const [w, size] = [Number(long.input.value), Number(large.input.value)];
    long.out.textContent = `+${w}%`;
    large.out.textContent = `${size}%`;
    for (const { input } of [long, large]) input.style.setProperty('--at', `${((Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100}%`);
    const [a, b] = [tight.set(words, w, size), roomy.set(words, w, size)];
    long.input.setAttribute('aria-valuetext', `${w}% longer. ${count(a, 'tear')} on the first card, ${b} on the second.`);
    large.input.setAttribute('aria-valuetext', `${size}%. ${count(a, 'tear')} on the first card, ${b} on the second.`);
  };
  long.input.addEventListener('input', update);
  large.input.addEventListener('input', update);

  const note = h('p', { class: 'pull-note', 'aria-live': 'polite' });
  const speak = (next: Words): void => {
    words = next;
    const more = Math.round((letters(next.text) / letters(ENGLISH.text) - 1) * 100);
    note.textContent = next === ENGLISH ? 'The words the card was made for.'
      : `${next.name}: the same words are ${more > 0 ? `${more}% longer` : more < 0 ? `${-more}% shorter` : 'as long'}${next.rtl ? ', and they start on the right' : ''}.`;
    update();
  };

  const choices = h('fieldset', { class: 'pull-languages' }, h('legend', {}, 'Another language'),
    ...LANGUAGES.map((l) => {
      const input = h('input', { type: 'radio', name: 'pull-language', value: l.lang, checked: l === ENGLISH });
      input.addEventListener('change', () => {
        if (select) select.value = '';
        speak(l);
      });
      return h('label', {}, input, h('span', {}, l.name));
    }));

  let select: HTMLSelectElement | null = null;
  if (translating) {
    select = h('select', { 'aria-label': 'More languages, translated by your browser' }, h('option', { value: '' }, 'More'), ...MORE.map(([code, name]) => h('option', { value: code }, name)));
    const picker = select;
    picker.addEventListener('change', () => {
      const [code, name] = MORE.find(([c]) => c === picker.value) ?? [];
      if (!code || !name) return;
      for (const input of choices.querySelectorAll('input')) input.checked = false;
      note.textContent = `Your browser is translating the card into ${name}.`;
      void (async () => {
        const pair = { sourceLanguage: 'en', targetLanguage: code };
        if (await translating.availability(pair) === 'unavailable') throw new Error('not known');
        const helper = await translating.create({
          ...pair,
          monitor: (m: EventTarget) => m.addEventListener('downloadprogress', (event) => {
            note.textContent = `Your browser is fetching ${name}: ${Math.round((event as ProgressEvent).loaded * 100)}%. It only has to do this once.`;
          }),
        });
        const text = await Promise.all(ENGLISH.text.map((t) => helper.translate(t))) as Words['text'];
        helper.destroy?.();
        if (picker.value === code) speak({ name, lang: code, rtl: code === 'ar', text });
      })().catch(() => {
        note.textContent = `Your browser can’t translate into ${name} here. The other languages are ready.`;
      });
    });
    choices.append(picker);
  }

  room.append(
    h('div', { class: 'pull-sliders' }, long.el, large.el),
    h('div', { class: 'pull-speech' }, choices, note),
    h('div', { class: 'pull-cards' }, tight.el, roomy.el));
  speak(ENGLISH);
  new ResizeObserver(update).observe(room);
  void document.fonts.ready.then(update);
}
