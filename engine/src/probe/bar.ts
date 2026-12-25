/** The contact bar as code. This part needs no page, so the server can write it down as well. */
import type { BarItem } from './contract';

/** What the patch says above the bar. */
export const BAR_LABEL = 'What people come for, always under the thumb';

const escape = (text: string): string => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export const barHtml = (items: BarItem[]): string =>
  `<nav class="quick-contact" aria-label="Contact">\n${items.map((i) => `  <a href="${escape(i.href)}">${escape(i.text)}</a>`).join('\n')}\n</nav>`;
