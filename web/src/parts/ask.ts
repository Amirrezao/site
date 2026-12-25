import samples from '../generated/samples.json';
import { server } from '../config';
import { atWork, h, say } from './dom';
import { askForReview, placesLeft } from './live';

/** The field where people paste their link. Without a server it offers the samples instead. */
export function ask(onSample: (id: string) => void): HTMLElement {
  if (!server) {
    return h('div', { class: 'ask' },
      h('p', { class: 'ask-label', id: 'ask-label' }, 'Then watch a whole website get fixed'),
      h('div', { class: 'ask-shops', role: 'group', 'aria-labelledby': 'ask-label' },
        ...samples.map((sample) => h('button', { type: 'button', class: 'button', onclick: () => onSample(sample.id) }, sample.trade))),
      h('p', { class: 'ask-note' }, 'For your own website there is ', h('a', { href: '#own' }, 'a bookmark that measures any page you have open'), '.'));
  }

  const input = h('input', {
    id: 'link', name: 'link', type: 'text', inputmode: 'url', autocomplete: 'url', autocapitalize: 'none',
    spellcheck: 'false', placeholder: 'yourshop.com', required: true, 'aria-describedby': 'ask-note',
  });
  const button = h('button', { type: 'submit', class: 'button' }, 'Review it');
  const note = h('p', { class: 'ask-note', id: 'ask-note' }, 'Free, with no sign-up. It takes about a minute. Two a day.');
  const trouble = h('p', { class: 'ask-trouble', role: 'alert' });
  const form = h('form', { class: 'ask', novalidate: true },
    h('label', { class: 'ask-label', for: 'link' }, 'Your website'),
    h('div', { class: 'ask-row' }, input, button), trouble, note);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const url = input.value.trim();
    trouble.textContent = '';
    input.removeAttribute('aria-invalid');
    if (!url) {
      trouble.textContent = 'Paste the address of your website first.';
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    atWork(button, true);
    button.textContent = 'Sending';
    void askForReview(url)
      .then((ticket) => {
        location.hash = ticket.state === 'done' ? `r-${ticket.id}` : `live-${ticket.id}`;
        if (ticket.reviewedAt) say('This page was reviewed recently. Here is the report.');
      })
      .catch((error: Error) => {
        trouble.textContent = error.message;
        input.setAttribute('aria-invalid', 'true');
        input.focus();
      })
      .finally(() => {
        atWork(button, false);
        button.textContent = 'Review it';
      });
  });

  void placesLeft().then((left) => {
    if (left === null) note.textContent = 'The review server is asleep right now. The samples below are always open.';
    else if (left === 0) note.textContent = 'Today’s free reviews are all taken. New ones open at midnight UTC, and the samples below are always open.';
    else if (left < 6) note.textContent = `Free, with no sign-up. It takes about a minute. ${left} left today.`;
  });
  return form;
}
