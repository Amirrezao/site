/** A small writer for zip files. The browser does the packing, this only puts the envelopes around it. */
export interface Paper {
  name: string;
  text: string;
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function pack(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function zip(papers: Paper[], when = new Date()): Promise<Blob> {
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const parts: Uint8Array[] = [];
  const list: Uint8Array[] = [];
  let at = 0;
  for (const { name, text } of papers) {
    const title = new TextEncoder().encode(name);
    const bytes = new TextEncoder().encode(text);
    const small = await pack(bytes);
    const both = (view: DataView, offset: number): void => {
      view.setUint16(offset, 20, true);
      view.setUint16(offset + 2, 0x0800, true);
      view.setUint16(offset + 4, 8, true);
      view.setUint16(offset + 6, time, true);
      view.setUint16(offset + 8, date, true);
      view.setUint32(offset + 10, crc32(bytes), true);
      view.setUint32(offset + 14, small.length, true);
      view.setUint32(offset + 18, bytes.length, true);
      view.setUint16(offset + 22, title.length, true);
    };
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    both(head, 4);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    both(entry, 6);
    entry.setUint32(42, at, true);
    parts.push(new Uint8Array(head.buffer), title, small);
    list.push(new Uint8Array(entry.buffer), title);
    at += 30 + title.length + small.length;
  }
  const size = list.reduce((sum, b) => sum + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, papers.length, true);
  end.setUint16(10, papers.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, at, true);
  return new Blob([...parts, ...list, new Uint8Array(end.buffer)] as BlobPart[], { type: 'application/zip' });
}
