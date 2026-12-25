import type { Report, SleeveCheck } from '@site/engine/types';
import { copyButton, h } from './dom';
import { count } from './format';

const CHECKS: Record<SleeveCheck['id'], { ask: string; yes: string; no: string; mended?: string }> = {
  names: { ask: 'Can it tell the buttons and fields apart?', yes: 'Everything it could press has a name.', no: 'Some things it could press have no name.', mended: 'Some of them had no name. On the repaired page, all of them do.' },
  steady: { ask: 'Does the page hold still?', yes: 'Nothing moves after it has loaded.', no: 'Things move while it loads, and it would press the wrong one.', mended: 'Things moved while it loaded. Now they stay where they are.' },
  words: { ask: 'Are the words there without scripts?', yes: 'Yes, in the file the server sends.', no: 'Most of them only appear after scripts have run.' },
  door: { ask: 'May it come in?', yes: 'The robots.txt lets assistants in.', no: 'The robots.txt turns some of them away.' },
  form: { ask: 'Does the form say what it is for?', yes: 'It has a name and a purpose an assistant can read.', no: 'It has no words for an assistant.', mended: 'It had no words for an assistant. On the repaired page, it does.' },
  guide: { ask: 'Is there a short guide to this website?', yes: 'There is an llms.txt.', no: 'There is no llms.txt. A first version is ready below.' },
};

/** A sleeve that is only basted on: what an assistant needs before it can do something here for a visitor. */
export function sleevePart(report: Report): HTMLElement | null {
  const { sleeve } = report;
  if (!sleeve) return null;
  const { before, after, form, guide } = sleeve;
  const good = (list: SleeveCheck[]): number => list.filter((c) => c.ok).length;
  const [was, is] = [good(before), good(after)];
  const paper = (title: string, text: string, code: string, name: string): HTMLElement => h('details', { class: 'code' },
    h('summary', {}, title), h('p', {}, text), h('pre', { tabindex: 0 }, h('code', {}, code)),
    h('div', { class: 'row' }, copyButton('Copy it', () => code), name ? save(name, code) : null));
  return h('div', { class: 'sleeve', role: 'group', 'aria-labelledby': 'sleeve-title' },
    h('div', { class: 'sleeve-head' },
      h('h3', { id: 'sleeve-title' }, 'Could an assistant do something here?'),
      h('p', { class: 'sleeve-count' }, h('span', { class: 'was' }, was), was === is ? null : h('b', { class: 'is' }, is), h('span', {}, `of ${count(before.length, 'thing')} it needs`)),
      h('p', {}, 'Some people already send an assistant to book a table or ask for a price. Browsers are still trying out how that should work, so this has no part in the score.')),
    h('ul', { class: 'sleeve-list' }, ...before.map((c) => {
      const now = after.find((x) => x.id === c.id) ?? c;
      const words = CHECKS[c.id];
      const state = c.ok ? 'was-fine' : now.ok ? 'is-mended' : 'is-open';
      return h('li', { class: state }, h('b', {}, words.ask),
        h('span', {}, c.ok ? words.yes : now.ok ? (words.mended ?? words.yes) : words.no));
    })),
    h('div', { class: 'sleeve-papers' },
      form ? paper('The form, with words for an assistant', 'Three attributes, straight from the proposal that Chrome is trying out. The form looks and works the same as before, and a person still has to press the button.', form, '') : null,
      paper('A first llms.txt', 'Written from what the page already says. Read it through, put it next to your home page, and keep it short.', guide, 'llms.txt')));
}

/** A button that saves some text as a file. */
export function save(name: string, text: string, label = 'Save it', type = 'text/plain'): HTMLButtonElement {
  const button = h('button', { type: 'button', class: 'button quiet' }, label);
  button.addEventListener('click', () => saveFile(name, new Blob([text], { type })));
  return button;
}

export function saveFile(name: string, file: Blob): void {
  const link = h('a', { href: URL.createObjectURL(file), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}
