import { calm } from '../config';
import { h } from './dom';

/**
 * The parts of a report, and what can be done with it. Arrow keys move along the bar in browsers
 * that know `focusgroup`. Everywhere else the Tab key does it, as with any other links.
 */
export function reportBar(sections: (HTMLElement | null)[], names: Record<string, string>, actions: HTMLElement[]): HTMLElement {
  const parts = sections.flatMap((el) => {
    const id = el?.id.replace('part-', '') ?? '';
    return names[id] ? [[id, names[id]] as const] : [];
  });
  const links = parts.map(([id, name]) => {
    const link = h('a', { href: `#part-${id}` }, name);
    // The address after the # belongs to the report itself, so the jump is made by hand.
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const part = document.getElementById(`part-${id}`);
      part?.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' });
      const title = part?.querySelector<HTMLElement>('h2');
      if (title) {
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      }
    });
    return link;
  });
  const inside = h('div', { class: 'bar-in', role: 'toolbar', 'aria-label': 'This report', focusgroup: 'toolbar inline' },
    h('div', { class: 'bar-parts' }, ...links), h('div', { class: 'bar-acts' }, ...actions));
  const bar = h('div', { class: 'report-bar' }, inside);
  watch(links);
  return bar;
}

/** Says which part is on the screen. New browsers find that out by themselves and only need to be told apart in the styles. */
function watch(links: HTMLAnchorElement[]): void {
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const link = links.find((a) => a.hash === `#${entry.target.id}`);
      if (!link || !entry.isIntersecting) continue;
      for (const a of links) a.removeAttribute('aria-current');
      link.setAttribute('aria-current', 'true');
      // The bar is longer than most screens, so it moves along with the report.
      const holder = link.parentElement!;
      const row = getComputedStyle(holder).overflowX === 'auto' ? holder : holder.parentElement!;
      row.scrollTo({ left: link.offsetLeft - row.clientWidth / 2 + link.offsetWidth / 2, behavior: calm.matches ? 'auto' : 'smooth' });
    }
  }, { rootMargin: '-30% 0px -60%' });
  requestAnimationFrame(() => {
    for (const link of links) {
      const part = document.getElementById(link.hash.slice(1));
      if (part) seen.observe(part);
    }
  });
}
