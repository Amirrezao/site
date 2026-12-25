/**
 * What an assistant needs when it is sent here to do something: names on everything it could press,
 * a page that holds still, a form that says what it is for, and a short guide. Part of this is still
 * being tried out by browsers, so none of it touches the score.
 */
import { askedServer, nameOf } from './assistant';
import { facts } from './business';
import type { Change, Sleeve } from './contract';
import { isSeen, pageUrl, pathOf, selectorFor, short, words } from './dom';

const FIELDS = 'input:not([type="hidden"], [type="submit"], [type="button"], [type="image"], [type="reset"]), select, textarea';

/** The form that matters: the one with the most fields that people can see. */
function mainForm(): HTMLFormElement | null {
  return [...document.querySelectorAll('form')]
    .map((form) => ({ form, n: [...form.querySelectorAll(FIELDS)].filter(isSeen).length }))
    .filter(({ n }) => n > 0)
    .sort((a, b) => b.n - a.n)[0]?.form ?? null;
}

/** What each form is for, told from the words around it. */
const PURPOSES: [RegExp, string, string][] = [
  [/table|tisch|table pour|mesa|tavolo|restaurant|guests?\b/i, 'book_table', 'Asks for a table'],
  [/book|appointment|termin|rendez|cita|prenot|reserv/i, 'request_booking', 'Asks for a booking'],
  [/order|bestell|command|pedido|ordin/i, 'place_order', 'Sends an order'],
  [/search|suche|recherche|buscar|cerca/i, 'search_site', 'Searches this website'],
  [/newsletter|subscribe|sign up/i, 'subscribe', 'Subscribes to the newsletter'],
  [/quote|estimate|angebot|devis|presupuesto|preventivo/i, 'request_quote', 'Asks for a quote'],
];

function purpose(form: HTMLFormElement): { name: string; text: string } {
  const holder = form.closest('section, article, div') ?? form;
  const near = [form.getAttribute('aria-label') ?? '', words(holder.querySelector('h1, h2, h3') ?? form).slice(0, 80), form.id, words(form.querySelector('button, input[type="submit"]') ?? form).slice(0, 40)].join(' ');
  const own = facts().name.text;
  const at = own ? ` at ${short(own, 50)}` : '';
  const found = PURPOSES.find(([pattern]) => pattern.test(near));
  return found ? { name: found[1], text: `${found[2]}${at}. A person has to confirm it.` } : { name: 'send_message', text: `Sends a message to the people${at}.` };
}

/** Attributes that turn the form into something an assistant can fill in while the visitor watches. */
export function planSleeve(): Change[] {
  const form = mainForm();
  if (!form || form.hasAttribute('toolname')) return [];
  const { name, text } = purpose(form);
  const at = { kind: 'attr' as const, rule: 'sleeve', path: pathOf(form), selector: selectorFor(form) };
  const changes: Change[] = [{ ...at, name: 'toolname', value: name }, { ...at, name: 'tooldescription', value: text }];
  for (const field of [...form.querySelectorAll(FIELDS)].filter(isSeen).slice(0, 12)) {
    // A label says the same to people and to machines. Only a field without one needs words of its own.
    if (field.hasAttribute('toolparamdescription') || (field as HTMLInputElement).labels?.length) continue;
    const words_ = nameOf(field) || field.getAttribute('placeholder') || (field.getAttribute('name') ?? '').replace(/[_-]+/g, ' ');
    if (words_) changes.push({ kind: 'attr', rule: 'sleeve', path: pathOf(field), selector: selectorFor(field), name: 'toolparamdescription', value: words_.trim() });
  }
  return changes;
}

const line = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The first version of an llms.txt: who this is, the facts, and where to find the rest. */
function guide(): string {
  const f = facts();
  const url = pageUrl();
  const name = f.name.text || document.title || url.hostname;
  const about = document.querySelector('meta[name="description"]')?.getAttribute('content')?.trim()
    || line(words(document.querySelector('main p, section p, p') ?? document.body)).slice(0, 240);
  const known = [
    f.phone.text && `- Phone: ${f.phone.text}`,
    f.address.text && `- Address: ${line(f.address.text)}`,
    f.hours.text && f.hours.text !== 'given for machines' && `- Opening hours: ${line(f.hours.text)}`,
  ].filter(Boolean);
  const seen = new Set<string>();
  const links = [...document.querySelectorAll<HTMLAnchorElement>('nav a[href], header a[href], main a[href], section a[href]')].flatMap((a) => {
    const text = line(words(a));
    if (!text || text.length > 50 || !/^https?:/.test(a.href) || new URL(a.href).origin !== url.origin || seen.has(text.toLowerCase())) return [];
    seen.add(text.toLowerCase());
    return [`- [${text}](${a.href})`];
  }).slice(0, 10);
  return [
    `# ${line(name)}`, '', `> ${line(about)}`, '',
    ...(known.length ? ['## Facts', '', ...known, ''] : []),
    ...(links.length ? ['## Pages', '', ...links, ''] : []),
  ].join('\n').trimEnd() + '\n';
}

export function sleeve(shift: number): Sleeve {
  const { share, welcome, guided } = askedServer();
  const things = [...document.querySelectorAll(`a[href], button, [role="button"], ${FIELDS}`)].filter((el) => isSeen(el) && !el.closest('[aria-hidden="true"]'));
  const form = mainForm();
  const described = form !== null && form.hasAttribute('toolname') && form.hasAttribute('tooldescription');
  return {
    checks: [
      { id: 'names', ok: things.every((el) => nameOf(el) !== '' || Boolean(el.getAttribute('placeholder')?.trim())) },
      { id: 'steady', ok: shift <= 0.1 },
      { id: 'words', ok: share === null || share >= 0.5 },
      { id: 'door', ok: welcome },
      ...(form ? [{ id: 'form' as const, ok: described }] : []),
      { id: 'guide', ok: guided },
    ],
    formless: form === null,
    guide: guide(),
  };
}
