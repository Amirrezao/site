import type { LiveRule } from '@site/engine/probe';
import { site } from '../config';
import { h, s, thread } from '../parts/dom';
import { day } from '../parts/format';
import { qrPath } from '../parts/qr';
import { address, code, stubButton } from '../parts/stub';
import type { Result } from './play';
import { KINDS } from './table';

const seconds = (ms: number): string => `${(ms / 1000).toFixed(ms < 1000 ? 2 : 1)} s`;

const LINES: Record<LiveRule, string> = { 'heavy-pictures': 'Photo', contrast: 'Text contrast', 'tap-small': 'Button', label: 'Card field', 'phone-far': 'Phone' };

/** The numbers on a ticket, in words. */
function facts(result: Result): string[] {
  return [
    `${result.breaks} broken, ${result.mended} repaired`,
    `Quickest repair: ${seconds(result.best)}`,
    ...(result.rounds ? [`Rounds won: ${result.rounds}`] : []),
  ];
}

/** The ticket people take home: what they broke, and what was measured before and after. */
export function openTicket(result: Result): void {
  const rows = KINDS.filter((k) => result.repairs.has(k)).map((kind): [string, string, string] => {
    const { before, after } = result.repairs.get(kind)!;
    return [LINES[kind], before, after];
  });
  const send = stubButton({
    shout: ['I tried', 'to break', 'this page.'], title: 'Repair ticket', line: 'Dahlia Day, flower shop', rows, facts: facts(result), file: 'repair-ticket.png',
  }, `I tried to break this page. ${site.address}`);
  const close = h('button', { type: 'button', class: 'button quiet' }, 'Back to the table');
  const dialog = h('dialog', { class: 'ticket-room', 'aria-labelledby': 'ticket-title' },
    h('div', { class: 'ticket' },
      h('div', { class: 'ticket-words' },
        h('h2', { id: 'ticket-title', tabindex: -1 }, 'Repair ticket'),
        h('p', { class: 'ticket-shop' }, 'Dahlia Day, flower shop'),
        h('ul', {}, ...rows.map(([name, before, after]) => h('li', {}, h('span', {}, name), h('span', { class: 'pair' },
          h('span', { class: 'was' }, before), thread(), h('span', { class: 'hidden' }, ' to '), h('b', { class: 'is' }, after))))),
        h('div', { class: 'ticket-end' },
          h('div', {}, ...facts(result).map((line) => h('p', {}, line)),
            h('p', { class: 'ticket-foot' }, day(new Date().toISOString()), h('br'), address)),
          code ? s('svg', { viewBox: `0 0 ${code.length} ${code.length}`, role: 'img', 'aria-label': `A code that opens ${address}`, 'shape-rendering': 'crispEdges' }, s('path', { d: qrPath(code) })) : null)),
      h('span', { class: 'ticket-stamp', 'aria-hidden': 'true' }, 'Measured', h('br'), 'twice')),
    h('div', { class: 'ticket-buttons' }, send, close));

  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  dialog.querySelector('h2')!.focus();
}
