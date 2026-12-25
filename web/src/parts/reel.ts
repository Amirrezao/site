/** Fetches the film of the repairs: the page as it was found, and every change after that. */
export async function unpack(src: string): Promise<object[]> {
  const answer = await fetch(src);
  if (!answer.ok) throw new Error('The film is not there any more.');
  const file = await answer.blob();
  // Some servers unpack such a file on its way, and then it arrives as plain text.
  const [a, b] = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const packed = a === 0x1f && b === 0x8b;
  const text = await new Response(packed ? file.stream().pipeThrough(new DecompressionStream('gzip')) : file).text();
  // The films of the samples bring their pictures and letters along.
  return JSON.parse(text.replaceAll('http://sample.page/', new URL('page/', new URL(src, document.baseURI)).href)) as object[];
}
