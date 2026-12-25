/** Three points for a phone call, in words the owner of the shop would use. */
import type { Finding, Report } from '@site/engine/types';
import { copyButton, h } from './dom';
import { show } from './format';

/** What it means for the business, and a question that starts a conversation instead of a lecture. */
const TALK: Record<string, { say: (was: string, is: string) => string; ask: string }> = {
  'phone-far': { say: (was, is) => `To call you, people have to scroll ${was} down first. With a button at the bottom it is ${is === '0 screens' ? 'one tap' : is}.`, ask: 'How many of your customers call before they come?' },
  'phone-plain': { say: () => 'Your phone number can’t be tapped. People have to remember it and type it in.', ask: 'Do most people find you on their phone?' },
  'slow-main': { say: (was, is) => `On a phone, it takes ${was} until your first screen is there. The same page can do it in ${is}.`, ask: 'Have you ever opened your own page outside, without wifi?' },
  'heavy-pictures': { say: (was, is) => `Your photos weigh ${was}. Saved at the right size, they look the same and weigh ${is}.`, ask: 'Who puts the photos on the page, and what do they use for it?' },
  contrast: { say: () => 'Some of your text is so pale that people skip it. A slightly deeper shade of the same colour is enough.', ask: 'Who are your customers? Do some of them wear reading glasses?' },
  'contrast-photo': { say: () => 'The words on your main photo are hard to read. A stronger colour or a soft shade is enough.', ask: 'What should somebody know after three seconds on your page?' },
  sideways: { say: (was) => `On a phone the page is ${was} wider than the screen, so everything wobbles under the thumb.`, ask: 'Have you tried to order something on your page with one hand?' },
  'text-tiny': { say: (was, is) => `The smallest text on your page is ${was}. At ${is} nobody has to zoom in.`, ask: 'Which part of the page do people ask you about, although it is written there?' },
  'tap-small': { say: (was, is) => `The button that matters most is only ${was} tall. A fingertip needs about ${is}.`, ask: 'What is the one thing people should do on your page?' },
  'no-hours': { say: () => 'Your opening hours are not on the page.', ask: 'How often do people ring you just to ask if you are open?' },
  'no-local-data': { say: () => 'Maps and assistants can’t read your details, so they guess or leave you out.', ask: 'Do you know what an assistant says when somebody asks for a shop like yours?' },
  'no-viewport': { say: () => 'The page was made before phones, and on one it is too small to read.', ask: 'When was the page built, and by whom?' },
  'text-grows': { say: (was) => `Many people set larger letters on their phone. On your page, things break before ${was === '100%' ? 'they get any larger' : `${was} are passed`}.`, ask: 'Do older customers find their way around your page?' },
};

/** A measured value the way somebody would say it on the phone. */
const spoken = (value: string): string => value.replace(/ s$/, ' seconds').replace(/ px$/, ' pixels').replace(/ MB$/, ' megabytes').replace(/ KB$/, ' kilobytes');

/** The points that are easiest to understand come first, and no two of them say the same. */
const ORDER = ['phone-far', 'phone-plain', 'slow-main', 'no-viewport', 'contrast-photo', 'contrast', 'sideways', 'heavy-pictures', 'no-hours', 'tap-small', 'text-tiny', 'text-grows', 'no-local-data'];
const SAME = [['phone-far', 'phone-plain'], ['slow-main', 'heavy-pictures'], ['contrast-photo', 'contrast', 'text-tiny']];

export function threePoints(report: Report): { say: string; ask: string }[] {
  const picked: Finding[] = [];
  for (const rule of ORDER) {
    const f = report.findings.find((x) => x.rule === rule);
    if (!f || picked.length === 3 || picked.some((p) => SAME.some((group) => group.includes(p.rule) && group.includes(rule)))) continue;
    picked.push(f);
  }
  return picked.map((f) => {
    const m = f.measure;
    const talk = TALK[f.rule]!;
    return { say: talk.say(m ? spoken(show(m.before, m.unit)) : '', m?.after === undefined ? '' : spoken(show(m.after, m.unit))), ask: talk.ask };
  });
}

export function callCard(report: Report, name: string): void {
  const points = threePoints(report);
  const good = report.good[0];
  const text = [
    name, '',
    ...(good ? [`Start with this: ${good}`, ''] : []),
    ...points.flatMap((p, i) => [`${i + 1}. ${p.say}`, `   Ask: ${p.ask}`, '']),
    `Then: “I have already tried the repairs on a copy of your page. May I show you both versions?”`,
  ].join('\n');
  const print = h('button', { type: 'button', class: 'button' }, 'Print the card');
  const close = h('button', { type: 'button', class: 'button quiet' }, 'Back to the report');
  const dialog = h('dialog', { class: 'card-room', 'aria-labelledby': 'card-title' },
    h('div', { class: 'call-card' },
      h('h2', { id: 'card-title', tabindex: -1 }, name),
      good ? h('p', { class: 'call-good' }, h('b', {}, 'Start with this. '), good) : null,
      h('ol', {}, ...points.map((p) => h('li', {}, h('p', {}, p.say), h('p', { class: 'call-ask' }, p.ask)))),
      h('p', { class: 'call-end' }, '“I have already tried the repairs on a copy of your page. May I show you both versions?”')),
    h('div', { class: 'row card-buttons' }, print, copyButton('Copy the text', () => text), close));
  print.addEventListener('click', () => {
    document.documentElement.classList.add('prints-card');
    addEventListener('afterprint', () => document.documentElement.classList.remove('prints-card'), { once: true });
    window.print();
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector('h2')!.focus();
}
