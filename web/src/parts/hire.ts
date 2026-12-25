/** The shortest way from a report to the person who can do the work. */
import type { Report } from '@site/engine/types';
import { site } from '../config';
import { h, say } from './dom';
import { threePoints } from './callcard';

/** A message that is already written, so nobody has to start with an empty page. */
function letter(report: Report, name: string): { subject: string; body: string } {
  const points = threePoints(report).map((p) => `- ${p.say}`).join('\n');
  return {
    subject: `The website of ${name}`,
    body: `Hello ${site.author.name.split(' ')[0]},\n\nI have read this report: ${location.href}\n\nThese points matter most to me:\n${points}\n\nCould you tell me what it would take to repair them on the real page?\n`,
  };
}

/** The button for the end of the page. While a report is open, it brings the report along. */
export function hireLink(report: Report, name: string): HTMLElement[] {
  const { linkedin, email, github } = site.author;
  const { subject, body } = letter(report, name);
  const to = email
    ? `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    : linkedin || github;
  const link = h('a', { class: 'button', id: 'hire', href: to, ...(email ? {} : { target: '_blank', rel: 'noopener' }) }, 'Hire the tailor');
  const told = h('span', { class: 'hire-told', 'aria-live': 'polite' }, 'The message is already written, and this report goes with it.');
  // Without a mail address the message goes along in the clipboard.
  if (!email) {
    link.addEventListener('click', () => {
      void navigator.clipboard?.writeText(body).then(() => {
        told.textContent = 'The message is in your clipboard. Paste it there.';
        say(told.textContent);
      }, () => undefined);
    });
  }
  return [link, told];
}
