import type { Critic, Look, Notes } from '@site/engine';

/** Finds an element of the outline by its first words, and by its kind when the words repeat. */
const at = (page: Look, text: string, tag?: string): string =>
  page.items.find((i) => i.text.startsWith(text) && (!tag || i.tag === tag))?.id ?? '';
const css = (ids: string[], body: string): string =>
  `${ids.filter(Boolean).map((id) => `[data-r="${id}"]`).join(', ')} { ${body} }`;

const prepared = (write: (page: Look) => Notes): Critic => ({
  name: 'prepared notes',
  look: (page) => Promise.resolve(write(page)),
  repair: () => Promise.resolve(null),
});

/**
 * Design notes for the three made-up shops. They pass through the same filter and the same
 * tests on the page as notes from the model.
 */
export const critics: Record<string, Critic> = {
  lupo: prepared((page) => ({
    summary: 'The food and the story are lovely, but the page whispers. People who want a table have to look for the button, the hours and the phone number.',
    good: ['The story sounds like a family wrote it, not an agency.', 'The photos make you hungry.'],
    problems: [
      {
        title: 'The main button doesn’t say what happens',
        why: '“Learn more” is a shrug. People come to a restaurant page to book a table or to see the menu.',
        quote: 'Learn more',
        advice: 'Name the action, and make it the strongest thing on the screen.',
        area: 'clarity',
        weight: 3,
        elements: [at(page, 'Learn more')],
        css: css([at(page, 'Learn more')], 'background-color: #7b2d26; color: #ffffff; font-size: 17px; font-weight: 700; padding: 13px 26px'),
      },
      {
        title: 'Everything speaks in the same thin voice',
        why: 'Headings, dishes and prices all look alike, so nothing leads the eye down the page.',
        quote: 'Our philosophy',
        advice: 'Give the headings more weight and let the prices stand out.',
        area: 'reading',
        weight: 2,
        elements: [at(page, 'Our philosophy'), at(page, 'Find us')],
        css: css(['Our philosophy', 'From the kitchen', 'Find us', 'Book a table'].map((t) => at(page, t, 'h2')), 'font-weight: 500; font-size: clamp(33px, 3.2vw, 42px); line-height: 1.15'),
      },
      {
        title: 'Opening hours hide at the bottom',
        why: 'Hungry people check two things first: are you open, and can I get a table.',
        quote: 'Find us',
        advice: 'Show today’s hours right under the headline.',
        area: 'clarity',
        weight: 2,
        elements: [at(page, 'Find us')],
        css: '',
      },
    ],
    words: [
      { id: at(page, 'Welcome to our website'), text: 'Handmade Italian food by the old market' },
      { id: at(page, 'Learn more'), text: 'Book a table' },
    ],
    description: 'Trattoria Lupo is a family restaurant by the old market. Pasta, pizza and panna cotta made by hand every morning. Open Tuesday to Saturday.',
    pictures: [
      { id: page.items.filter((i) => i.tag === 'picture')[0]?.id ?? '', text: 'Pizza Margherita with fresh basil on a wooden board' },
      { id: page.items.filter((i) => i.tag === 'picture')[1]?.id ?? '', text: 'Panna cotta with raspberries and red sauce' },
    ],
  })),
  northside: prepared((page) => ({
    summary: 'A clear promise and honest prices, on a page that is hard to read and slides around under your thumb.',
    good: ['The headline makes a promise people care about.', 'Prices are on the page, with no need to ask.'],
    problems: [
      {
        title: 'Orange shouts from three places at once',
        why: 'The strip, the logo and the button all ask for attention, so the button loses.',
        quote: 'OPEN SATURDAYS',
        advice: 'Keep the bright colour for the one thing people should press.',
        area: 'clarity',
        weight: 2,
        elements: [at(page, 'OPEN SATURDAYS')],
        css: css([at(page, 'OPEN SATURDAYS')], 'background-color: #17191b; color: #d5dade; font-size: 14px; padding: 9px 12px; line-height: 1.5'),
      },
      {
        title: 'The booking button looks like a label',
        why: 'It is the most valuable thing on the page and it is smaller than the photo caption would be.',
        quote: 'BOOK A REPAIR',
        advice: 'Make it big enough to press with cold hands.',
        area: 'touch',
        weight: 2,
        elements: [at(page, 'BOOK A REPAIR')],
        css: css([at(page, 'BOOK A REPAIR'), at(page, 'SEND')], 'font-size: 17px; padding: 14px 26px; border-radius: 6px'),
      },
      {
        title: 'Used bikes have a link but no bikes',
        why: 'The menu promises used bikes, and the page never shows one.',
        quote: 'Used bikes',
        advice: 'Add the bikes, or take the link out of the menu.',
        area: 'clarity',
        weight: 1,
        elements: [at(page, 'Used bikes')],
        css: '',
      },
      // This one is wrong on purpose. It shows what happens to a note that the page contradicts.
      {
        title: 'There is no phone number',
        why: 'Somebody with a flat tyre wants to call, and the page has no phone number.',
        quote: '',
        advice: 'Put the number at the top.',
        area: 'clarity',
        weight: 3,
        elements: [],
        css: '',
      },
    ],
    words: [],
    description: '',
    pictures: [{ id: page.items.filter((i) => i.tag === 'picture')[0]?.id ?? '', text: 'Orange road bike leaning against a dark brick wall' }],
  })),
  fern: prepared((page) => ({
    summary: 'A warm little shop with a page that is almost invisible. The words are so pale that the flowers do all the talking.',
    good: ['The headline is kind, and it says what they sell.', 'The photos show real care.'],
    problems: [
      {
        title: 'Pretty letters, hard sentences',
        why: 'The handwriting works for a logo. In a whole sentence people have to decode it word by word.',
        quote: 'Flowers for the big days and the ordinary ones',
        advice: 'Keep the handwriting for the name and set headings in the plain font.',
        area: 'reading',
        weight: 3,
        elements: [at(page, 'Flowers for the big days'), at(page, 'Getting married?')],
        css: css(
          [at(page, 'Flowers for the big days'), ...['This week', 'Getting married?', 'About the shop', 'Visit'].map((t) => at(page, t, 'h2'))],
          'font-family: inherit; font-weight: 500; font-size: clamp(30px, 3.4vw, 44px); line-height: 1.2; letter-spacing: -0.3px',
        ),
      },
      {
        title: 'The way into the shop is a thin line',
        why: 'The first link people need looks like a footnote under the text.',
        quote: 'See this week’s flowers',
        advice: 'Turn it into a real button.',
        area: 'clarity',
        weight: 2,
        elements: [at(page, 'See this week')],
        css: css([at(page, 'See this week')], 'display: inline-block; background-color: #a63a55; color: #ffffff; font-size: 16px; font-weight: 500; padding: 13px 22px; border-radius: 40px; text-decoration: none'),
      },
      {
        title: 'You can look, but you can’t order',
        why: 'Each bouquet has a price and no way to buy it or ask for it.',
        quote: 'Lavender posy',
        advice: 'Add an “Order” or “Ask about this” button to every bouquet.',
        area: 'clarity',
        weight: 3,
        elements: [at(page, 'Lavender posy'), at(page, 'Late dahlias')],
        css: '',
      },
    ],
    words: [],
    description: 'Fern & Fold ties bouquets by hand every morning on Canal Street. Seasonal flowers, plants and three weddings a month.',
    pictures: page.items
      .filter((i) => i.tag === 'picture')
      .map((i, n) => ({ id: i.id, text: ['Bouquet of dahlias in a white vase', 'Lavender and cream posy wrapped in brown paper', 'Pink dahlia, close up', 'Fern in a pale clay pot'][n] ?? '' })),
  })),
};
