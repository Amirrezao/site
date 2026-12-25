import type { AssistantLine, AssistantView, Report } from '@site/engine/types';
import { calm } from '../config';
import { h, say, thread } from './dom';
import { count } from './format';
import { sleevePart } from './sleeve';

const KIND: Record<AssistantLine['kind'], string> = {
  heading: 'heading', text: 'text', link: 'link', button: 'button', field: 'field', picture: 'picture',
};

/** What a screen reader would say out loud when it reaches this line. */
export function spoken(line: AssistantLine): string {
  const name = line.text || (line.kind === 'picture' && line.hint ? line.hint.replace(/[-_.]+/g, ' ') : '');
  switch (line.kind) {
    case 'heading':
      return `Heading level ${line.level ?? 1}, ${name || 'blank'}`;
    case 'link':
      return name ? `Link, ${name}` : 'Link';
    case 'button':
      return name ? `${name}, button` : 'Button';
    case 'field':
      return name ? `${name}, edit text` : 'Edit text, blank';
    case 'picture':
      return name ? `Image, ${name}` : 'Image';
    default:
      return name;
  }
}

function lineItem(line: AssistantLine, changed: boolean): HTMLLIElement {
  const lost = line.lost ? (line.kind === 'picture' && line.hint ? `Only a file name: ${line.hint}` : 'No name at all') : '';
  return h('li', { class: `heard${line.lost ? ' is-lost' : ''}${changed ? ' is-new' : ''}`, 'data-kind': line.kind },
    h('span', { class: 'heard-kind' }, line.kind === 'heading' ? `heading ${line.level ?? ''}` : KIND[line.kind]),
    h('span', { class: 'heard-text' }, lost || line.text));
}

const SOURCE = { data: 'Stated as data', page: 'Only in the text', missing: 'Not found' } as const;
const QUESTION: Record<string, string> = {
  'Who this is': 'Who is this?', 'What they do': 'What do they do?', 'Phone number': 'How can I call them?',
  'Opening hours': 'When are they open?', Address: 'Where are they?', 'What to press': 'What can I do here?',
};

function answers(before: AssistantView, after: AssistantView): HTMLElement {
  return h('div', { class: 'answers' },
    h('h3', {}, 'What an assistant could answer'),
    h('p', { class: 'answers-lead' }, '“Stated as data” means that it is written down in a form that maps, search engines and assistants can use without guessing.'),
    h('ul', {}, ...after.facts.map((now) => {
      const was = before.facts.find((f) => f.label === now.label) ?? now;
      const better = was.source !== now.source;
      return h('li', { class: `answer ${now.source}` },
        h('span', { class: 'answer-ask' }, QUESTION[now.label] ?? now.label),
        h('span', { class: 'answer-text' }, now.text && now.text !== 'given for machines' ? now.text : now.source === 'missing' ? 'No answer on the page' : 'Yes, for every day of the week'),
        h('span', { class: 'answer-source' },
          better ? h('span', { class: 'was' }, SOURCE[was.source]) : null, better ? thread() : null, h('b', {}, SOURCE[now.source])));
    })),
    before.ready === null ? null : h('p', { class: 'answers-more' },
      before.ready >= 0.5
        ? `${Math.round(before.ready * 100)}% of the words are in the file the server sends, so readers that don’t run scripts can work with it.`
        : `Only ${Math.round(before.ready * 100)}% of the words are in the file the server sends. Readers that don’t run scripts see little more than an empty page.`),
    before.readers.every((r) => r.welcome)
      ? h('p', { class: 'answers-more' }, 'The robots.txt lets search engines and assistants in.')
      : h('p', { class: 'answers-more' }, `Turned away by the robots.txt: ${before.readers.filter((r) => !r.welcome).map((r) => r.name).join(', ')}.`));
}

/** The page for everybody who can't look at it: as a list, out loud, and as answers. */
export function readout(report: Report): HTMLElement | null {
  const views = report.assistant;
  if (!views) return null;
  const known = new Set(views.before.lines.map((l) => `${l.kind}|${l.text}`));
  const list = h('ol', { class: 'heard-list', tabindex: 0, 'aria-label': 'The page, line by line' });
  let when: 'before' | 'after' = 'before';
  let reading = 0;

  const stop = (): void => {
    reading++;
    speechSynthesis?.cancel();
    listen.textContent = 'Listen to it';
    for (const li of list.children) li.classList.remove('is-now');
  };
  const draw = (): void => {
    stop();
    list.replaceChildren(...views[when].lines.map((l) => lineItem(l, when === 'after' && !known.has(`${l.kind}|${l.text}`))));
    list.scrollTop = 0;
  };
  const listen = h('button', { type: 'button', class: 'button chalky' }, 'Listen to it');
  listen.addEventListener('click', () => {
    if (listen.textContent === 'Stop') return stop();
    speechSynthesis.cancel();
    const run = ++reading;
    const lines = views[when].lines;
    listen.textContent = 'Stop';
    const next = (i: number): void => {
      if (run !== reading) return;
      for (const li of list.children) li.classList.remove('is-now');
      const li = list.children[i] as HTMLElement | undefined;
      if (!li) return stop();
      li.classList.add('is-now');
      list.scrollTo({ top: li.offsetTop - list.clientHeight * 0.35, behavior: calm.matches ? 'auto' : 'smooth' });
      const voice = new SpeechSynthesisUtterance(spoken(lines[i]!));
      voice.lang = document.documentElement.lang;
      voice.rate = 1.15;
      voice.onend = () => next(i + 1);
      voice.onerror = () => run === reading && stop();
      speechSynthesis.speak(voice);
    };
    next(0);
  });
  addEventListener('hashchange', stop, { once: true });

  const tab = (value: typeof when, label: string): HTMLElement => {
    const input = h('input', { type: 'radio', name: 'heard', value, checked: value === when });
    input.addEventListener('change', () => {
      when = value;
      draw();
      say(label);
    });
    return h('label', {}, input, h('span', {}, label));
  };
  const element = h('section', { class: 'readout', id: 'part-looks', 'aria-labelledby': 'readout-title' },
    h('div', { class: 'wrap' },
      h('div', { class: 'section-head' },
        h('h2', { id: 'readout-title' }, 'The page without its looks'),
        h('p', {}, 'Some visitors can’t see your page, and some readers aren’t people at all. This list is what screen readers and assistants have to work with.')),
      h('div', { class: 'readout-grid' },
        h('div', { class: 'heard-frame' },
          h('div', { class: 'heard-bar' },
            h('fieldset', { class: 'switch' }, h('legend', { class: 'hidden' }, 'Version'), tab('before', 'Before'), tab('after', 'After')),
            'speechSynthesis' in window ? listen : null),
          list,
          h('p', { class: 'heard-sum' }, sum(views.before.lines, views.after.lines))),
        answers(views.before, views.after)),
      sleevePart(report)));
  draw();
  return element;
}

function sum(before: AssistantLine[], after: AssistantLine[]): string {
  const lost = (lines: AssistantLine[]): number => lines.filter((l) => l.lost).length;
  const [was, is] = [lost(before), lost(after)];
  if (!was) return 'Everything on this page has a name.';
  return is === 0
    ? `${count(was, 'thing')} had no name. Now all of them do.`
    : `${count(was, 'thing')} had no name. ${is === was ? 'They still need one from you.' : `${count(is, 'thing')} still need${is === 1 ? 's' : ''} one from you.`}`;
}
