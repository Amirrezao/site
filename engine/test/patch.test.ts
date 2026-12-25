import { describe, expect, it } from 'vitest';
import { readNoteCss } from '../src/agent/patch';
import { cssFor } from '../src/assemble';
import type { Change, OutlineItem } from '../src/probe/contract';

const item = (id: string, selector: string): OutlineItem =>
  ({ id, path: `html>body>${selector}`, selector, tag: 'button', text: 'Book', look: '', box: { x: 0, y: 0, w: 90, h: 30 } }) as OutlineItem;
const items = [item('r1', '.book'), item('r2', 'h1')];
const read = (css: string) => readNoteCss(css, 'eye-0', items) as Extract<Change, { kind: 'css' }>[];

describe('CSS written by the model', () => {
  it('is moved from the ids it was shown to the selectors of the website', () => {
    expect(read('[data-r="r1"], [data-r=r2] { padding: 14px 26px; font-size: 18px }')).toEqual([
      expect.objectContaining({ selector: '.book,\nh1', decls: { padding: '14px 26px', 'font-size': '18px' } }),
    ]);
  });

  it('cannot reach anything it was not shown', () => {
    expect(read('body { color: #000 }')).toEqual([]);
    expect(read('[data-r="r9"] { color: #000 }')).toEqual([]);
  });

  it.each([
    'background-color: url(https://evil.example/pixel)', 'position: fixed', 'animation: spin 1s infinite', 'z-index: 9999',
    'display: none', 'content: "Sale"', 'opacity: 0', 'color: var(--x)', 'width: expression(alert(1))', 'font-family: Papyrus',
    'font-size: 9px', 'font-size: 13px', 'font-size: 400px', 'transform: scale(0)',
  ])('loses %s on the way', (bad) => {
    const [change] = read(`[data-r="r1"] { font-weight: 700; ${bad} }`);
    expect(Object.keys(change!.decls)).not.toContain(bad.split(':')[0]);
  });

  it('cannot break out of its block', () => {
    const changes = read('[data-r="r1"] { color: #000 } } body { display: none } @media print { [data-r="r2"] { color: #111 } }');
    expect(changes.map((c) => [c.selector, c.decls])).toEqual([
      ['.book', { color: '#000' }],
      ['h1', { color: '#111' }],
    ]);
  });

  it('keeps what is plain and useful', () => {
    const [change] = read('[data-r="r1"] { background-color: #7b2d26 !important; color: #fff; border-radius: 6px; display: inline-flex }');
    expect(change!.decls).toEqual({ 'background-color': '#7b2d26', color: '#fff', 'border-radius': '6px', display: 'inline-flex' });
  });

  it('is cut off after eight blocks', () => {
    expect(read('[data-r="r1"] { color: #000 }'.repeat(30))).toHaveLength(8);
  });
});

describe('the patch', () => {
  const css = `/* Pale text */
.a,
.b {
  color: #111;
}

.c {
  color: #222;
}

/* Too large */
.d {
  width: 1px;
}

@media (max-width: 760px) {
  /* Small text */
  p {
    font-size: 16px;
  }

  small {
    font-size: 14px;
  }

  /* Thin buttons */
  a {
    min-height: 44px;
  }
}`;

  it('can be read one problem at a time', () => {
    expect(cssFor(css, 'Pale text')).toBe('.a,\n.b {\n  color: #111;\n}\n\n.c {\n  color: #222;\n}');
    expect(cssFor(css, 'Too large')).toBe('.d {\n  width: 1px;\n}');
    expect(cssFor(css, 'Small text')).toBe('p {\n  font-size: 16px;\n}\n\nsmall {\n  font-size: 14px;\n}');
    expect(cssFor(css, 'Thin buttons')).toBe('a {\n  min-height: 44px;\n}');
    expect(cssFor(css, 'Something else')).toBe('');
  });
});
