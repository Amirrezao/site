import type { LabelFault, LabelSide, Report } from '@site/engine/types';
import { asset } from '../config';
import { copyButton, h, say } from './dom';
import { saveFile } from './sleeve';

const FAULT: Record<LabelFault, string> = {
  'no-picture': 'There is no picture.',
  'lost-picture': 'The picture it names doesn’t arrive.',
  'small-picture': 'The picture is so small that most apps show it as a stamp.',
  'heavy-picture': 'The picture weighs more than 600 KB, and the largest chat app leaves it out.',
  'cut-picture': 'The picture has another shape than the frame, so something gets cut off.',
  'short-address': 'The address of the picture is not complete, so no app can find it.',
  'no-text': 'There is no description.',
  'empty-title': 'The title could belong to anybody.',
  'long-title': 'The title is so long that it gets cut off.',
};

type Place = 'chat' | 'feed' | 'search';
const PLACES: Record<Place, string> = { chat: 'In a chat', feed: 'In a feed', search: 'In a search' };

/** One label, drawn the way most apps do it. */
function card(side: LabelSide, address: string, place: Place): HTMLElement {
  const picture = side.shot && place !== 'search' ? h('img', { src: asset(side.shot.src), width: side.shot.width, height: side.shot.height, alt: '', loading: 'lazy', decoding: 'async' }) : null;
  const letter = h('i', { class: 'card-letter', 'aria-hidden': 'true' }, (side.site || side.title || address).trim().charAt(0).toUpperCase());
  const title = h('b', { class: 'card-title' }, side.title || address);
  const text = side.text ? h('span', { class: 'card-text' }, side.text) : null;
  const where = h('span', { class: 'card-where' }, place === 'search' && side.site ? `${side.site}, ${address}` : address);
  const inside = h('div', { class: `link-card at-${place}${picture ? '' : ' is-bare'}` },
    ...(place === 'search' ? [h('span', { class: 'card-top' }, letter, where), title, text ?? h('span', { class: 'card-text is-missing' }, 'Whatever the search engine finds on the page')] : [picture, h('div', { class: 'card-words' }, title, text, where)]).filter((x) => x !== null));
  return place === 'chat' ? h('div', { class: 'bubble' }, inside, h('span', { class: 'bubble-link' }, address)) : inside;
}

/** The label in the collar: what people see before they open the page. */
export function labelPart(report: Report): HTMLElement | null {
  const { label } = report;
  if (!label || !label.faults.length || !label.code) return null;
  const { before, after, faults, address, code } = label;
  let place: Place = 'chat';
  const [was, is] = [h('div', { class: 'label-side' }), h('div', { class: 'label-side' })];
  const save = h('button', { type: 'button', class: 'button' }, 'Save the picture');
  save.addEventListener('click', () => {
    void fetch(asset(after.shot!.src)).then((r) => r.blob()).then((file) => {
      saveFile('share.jpg', file);
      say('The picture was saved.');
    }).catch(() => say('The picture could not be saved.'));
  });
  const wrong = h('ul', { class: 'label-faults' }, ...faults.map((f) => h('li', {}, FAULT[f])));
  const use = h('div', { class: 'label-use' },
    h('div', { class: 'row' }, after.shot ? save : null, copyButton('Copy the lines for the page', () => code)),
    h('p', {}, 'Every app draws it a little differently. Put the picture next to your home page under the name share.jpg, and the lines into the head of the page.'));
  const draw = (): void => {
    was.replaceChildren(h('h3', {}, 'As it was found'), card(before, address, place), wrong);
    is.replaceChildren(h('h3', {}, 'With a new label'), card(after, address, place), use);
  };
  const tab = (value: Place): HTMLElement => {
    const input = h('input', { type: 'radio', name: 'label-place', value, checked: value === place });
    input.addEventListener('change', () => {
      place = value;
      draw();
      say(PLACES[value]);
    });
    return h('label', {}, input, h('span', {}, PLACES[value]));
  };
  draw();
  return h('section', { class: 'label-part wrap', id: 'part-link', 'aria-labelledby': 'link-title' },
    h('div', { class: 'section-head' },
      h('h2', { id: 'link-title' }, 'The label in the collar'),
      h('p', {}, 'When somebody sends the link, this is all their friends get to see. The new one is made from the page’s own words, letters, colours and photo.')),
    h('div', { class: 'label-in' },
      h('fieldset', { class: 'switch' }, h('legend', { class: 'hidden' }, 'Where the link is sent'), ...(Object.keys(PLACES) as Place[]).map(tab)),
      h('div', { class: 'label-sides' }, was, is)));
}
