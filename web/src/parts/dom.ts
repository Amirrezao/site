type Child = Node | string | number | null | undefined | false;
type Props = Record<string, string | number | boolean | null | undefined | ((event: never) => void)>;

/** Builds an element. Text always goes in as text, so nothing from a report can become markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (typeof value === 'function') el.addEventListener(name.slice(2), value as unknown as EventListener);
    else if (name === 'style') el.style.cssText = String(value);
    else el.setAttribute(name, value === true ? '' : String(value));
  }
  el.append(...children.filter((c): c is Node | string | number => c !== null && c !== undefined && c !== false).map((c) => (typeof c === 'number' ? String(c) : c)));
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';

export function s(tag: string, props: Record<string, string | number> = {}, ...children: (Node | string)[]): SVGElement {
  const el = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(props)) el.setAttribute(name, String(value));
  el.append(...children);
  return el;
}

export const $ = <T extends HTMLElement = HTMLElement>(selector: string): T => {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Nothing matches ${selector}`);
  return el;
};

export const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** A short piece of blue thread that points from the old value to the new one. */
export const thread = (): SVGElement =>
  s('svg', { class: 'thread', viewBox: '0 0 34 12', width: 34, height: 12, 'aria-hidden': 'true' },
    s('path', { d: 'M1 6h27', 'stroke-dasharray': '5 4' }), s('path', { d: 'm25 2 6 4-6 4' }));

/** Tells people who use a screen reader what just changed. */
export function say(text: string): void {
  let live = document.getElementById('live');
  if (!live) {
    live = h('div', { id: 'live', class: 'hidden', 'aria-live': 'polite' });
    document.body.append(live);
  }
  live.textContent = text;
}

const hold = (event: Event): void => {
  event.preventDefault();
  event.stopImmediatePropagation();
};

/** A button that is busy. Switched off, it would lose the focus, so it stays and just doesn't answer. */
export function atWork(button: HTMLButtonElement, busy: boolean): void {
  if (busy) {
    button.addEventListener('click', hold, true);
    button.setAttribute('aria-disabled', 'true');
  } else {
    button.removeEventListener('click', hold, true);
    button.removeAttribute('aria-disabled');
  }
}

/** A button that copies something and says so. */
export function copyButton(label: string, text: () => string): HTMLButtonElement {
  const button = h('button', { type: 'button', class: 'button quiet' }, label);
  let back: ReturnType<typeof setTimeout> | undefined;
  button.addEventListener('click', () => {
    void navigator.clipboard.writeText(text()).then(
      () => 'Copied',
      () => 'Select the text and copy it',
    ).then((result) => {
      button.textContent = result;
      say(result);
      clearTimeout(back);
      back = setTimeout(() => (button.textContent = label), 2200);
    });
  });
  return button;
}
