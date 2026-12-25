import type { Change, OutlineItem } from '../probe/contract';

/**
 * The model may suggest CSS, but it never gets to write any it likes.
 * Only these properties pass, with plain values, on elements it was shown.
 */
const ALLOWED = new Set([
  'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing',
  'text-align', 'text-transform', 'text-wrap', 'text-decoration', 'text-shadow', 'overflow-wrap',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'margin-block', 'margin-inline',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'padding-block', 'padding-inline',
  'gap', 'row-gap', 'column-gap', 'width', 'max-width', 'min-width', 'min-height',
  'border', 'border-width', 'border-color', 'border-style', 'border-radius', 'box-shadow',
  'display', 'align-items', 'justify-content', 'flex-direction', 'flex-wrap', 'order', 'object-fit',
]);

const DISPLAY = /^(block|inline-block|flex|inline-flex|grid)$/;
const SAFE_VALUE = /^[\w\s#%.,()/+*-]{1,90}$/;
const RISKY = /url|expression|import|var\(|attr\(|javascript|calc\(.{40,}/i;

function cleanDeclarations(body: string): Record<string, string> {
  const decls: Record<string, string> = {};
  for (const line of body.split(';')) {
    const at = line.indexOf(':');
    if (at < 1) continue;
    const prop = line.slice(0, at).trim().toLowerCase();
    const value = line.slice(at + 1).replace(/!important/i, '').trim();
    if (!ALLOWED.has(prop) || !SAFE_VALUE.test(value) || RISKY.test(value)) continue;
    if (prop === 'display' && !DISPLAY.test(value)) continue;
    if (prop === 'font-family' && value !== 'inherit') continue;
    if (prop === 'font-size') {
      const px = /^([\d.]+)px$/.exec(value);
      const rem = /^([\d.]+)rem$/.exec(value);
      const size = px ? Number(px[1]) : rem ? Number(rem[1]) * 16 : 16;
      if (size < 14 || size > 72) continue;
    }
    decls[prop] = value;
  }
  return decls;
}

/** Reads the model's CSS, keeps what is safe, and swaps its ids for the site's own selectors. */
export function readNoteCss(css: string, rule: string, items: OutlineItem[]): Change[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const changes: Change[] = [];
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const block of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const found = [...block[1]!.matchAll(/\[data-r=["']?(r\d+)["']?\]/g)]
      .map((m) => byId.get(m[1]!))
      .filter((i): i is OutlineItem => i !== undefined);
    const decls = cleanDeclarations(block[2]!);
    if (!found.length || !Object.keys(decls).length) continue;
    const unique = [...new Map(found.map((i) => [i.path, i])).values()];
    changes.push({
      kind: 'css',
      rule,
      selector: unique.map((i) => i.selector).join(',\n'),
      decls,
      paths: unique.map((i) => i.path),
    });
  }
  return changes.slice(0, 8);
}
