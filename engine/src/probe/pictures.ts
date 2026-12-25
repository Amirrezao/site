import { boxOf, isSeen, pageUrl, pathOf } from './dom';
import type { ImageFact, Shrunk } from './contract';

/** Every picture on the page with its real size and the size it is shown at. */
export function images(): ImageFact[] {
  const list: ImageFact[] = [];
  for (const img of document.images) {
    if (!img.currentSrc || !img.naturalWidth) continue;
    const box = boxOf(img);
    if (box.w < 2) continue;
    const style = getComputedStyle(img);
    list.push({
      path: pathOf(img),
      src: img.currentSrc,
      natural: [img.naturalWidth, img.naturalHeight],
      shown: [Math.round(box.w), Math.round(box.h)],
      sized: (img.hasAttribute('width') && img.hasAttribute('height')) || style.aspectRatio !== 'auto',
      y: box.y,
      background: false,
    });
  }
  for (const el of document.querySelectorAll('header, section, div, main, footer, a, figure, aside')) {
    const image = getComputedStyle(el).backgroundImage;
    const url = /url\("([^"]+)"\)/.exec(image)?.[1];
    if (!url || url.startsWith('data:') || !isSeen(el)) continue;
    const box = boxOf(el);
    list.push({
      path: pathOf(el),
      src: new URL(url, pageUrl()).href,
      natural: [0, 0],
      shown: [Math.round(box.w), Math.round(box.h)],
      sized: true,
      y: box.y,
      background: true,
    });
    if (list.length > 60) break;
  }
  return list;
}

const toBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** True when some of the picture is see-through. A tiny copy is enough to find out. */
function seeThrough(bitmap: ImageBitmap): boolean {
  const pen = new OffscreenCanvas(24, 24).getContext('2d')!;
  pen.drawImage(bitmap, 0, 0, 24, 24);
  return pen.getImageData(0, 0, 24, 24).data.some((value, i) => i % 4 === 3 && value < 250);
}

/**
 * Re-encodes one picture at the size it is shown at, twice as dense for sharp phone screens.
 * `source` is the picture's address, or a data: URL when the site does not share its files.
 */
export async function shrink(source: string, shown: [number, number]): Promise<Shrunk | null> {
  let blob: Blob;
  try {
    const answer = await fetch(source, { cache: 'force-cache' });
    if (!answer.ok) return null;
    blob = await answer.blob();
  } catch {
    return null;
  }
  if (/svg|gif/.test(blob.type)) return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return null;
  }
  const scale = Math.min(1, Math.max((shown[0] * 2) / bitmap.width, (shown[1] * 2) / bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(bitmap, 0, 0, width, height);
  let smaller = await canvas.convertToBlob({ type: 'image/webp', quality: 0.78 });
  // A browser that can't write WebP hands back a PNG without a word, and that is no way to save a photo.
  if (smaller.type !== 'image/webp' && !seeThrough(bitmap)) smaller = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
  if (smaller.size >= blob.size) return null;
  return {
    type: smaller.type,
    width,
    height,
    natural: [bitmap.width, bitmap.height],
    bytes: smaller.size,
    data: await toBase64(smaller),
  };
}
