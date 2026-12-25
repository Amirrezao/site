/** The styles and letters of the website, for a room on somebody else's page or a window of its own. */
import base from '../styles/base.css?inline';
import parts from '../styles/parts.css?inline';

/** Turns our styles into sheets for another place. Sheets made this way are welcome where a page forbids styles in its text. */
export function dress(home: string, extra: string[], scope: ':host' | ':root', Sheet: typeof CSSStyleSheet = CSSStyleSheet): CSSStyleSheet[] {
  return [base, parts, ...extra].map((css) => {
    const sheet = new Sheet();
    sheet.replaceSync(css
      .replaceAll(':root', scope)
      // The other page decides how large its rem is, so ours are counted in pixels.
      .replace(/(\d*\.?\d+)rem\b/g, (_, n: string) => `${Number(n) * 16}px`)
      .replace(/url\((["']?)(?!["']?(?:data:|https?:|#))(?:\.{0,2}\/)*/g, `url($1${home}`));
    return sheet;
  });
}

/** Brings our letters along. The result takes them away again. */
export function letters(home: string, page: Document = document, Face: typeof FontFace = FontFace): () => void {
  const list = [
    new Face('Archivo', `url(${home}fonts/archivo.woff2)`, { weight: '500 850', stretch: '62% 100%' }),
    new Face('Atkinson', `url(${home}fonts/atkinson.woff2)`, { weight: '200 800' }),
  ];
  for (const font of list) {
    page.fonts.add(font);
    font.load().catch(() => undefined);
  }
  return () => { for (const font of list) page.fonts.delete(font); };
}

export async function copyText(text: string, room: Node): Promise<void> {
  const page = room.ownerDocument!;
  try {
    await page.defaultView!.navigator.clipboard.writeText(text);
  } catch {
    // Pages without https have no clipboard of their own.
    const holder = page.createElement('textarea');
    holder.style.cssText = 'position:absolute;left:-999px';
    holder.value = text;
    room.appendChild(holder);
    holder.select();
    page.execCommand('copy');
    holder.remove();
  }
}
