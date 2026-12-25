import type { Probe } from '@site/engine/probe';

/** One copy of the page, open in a frame that is as wide as a phone. */
export interface Sheet {
  el: HTMLIFrameElement;
  win: Window;
  probe: Probe;
}

/** What the page should take its screen for. The frame shows the part between the bars of the browser. */
const PHONE = { width: 390, height: 844, availWidth: 390, availHeight: 844 };

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The document in the frame, or null while there is none that we may touch. */
function pageIn(el: HTMLIFrameElement): Document | null {
  try {
    const page = el.contentDocument;
    return page?.body?.childElementCount && page.URL !== 'about:blank' ? page : null;
  } catch {
    return null;
  }
}

/** Waits until the page has loaded. A slow advert may not hold it up for ever. */
async function settled(el: HTMLIFrameElement, patience: number): Promise<Document | null> {
  const start = performance.now();
  let refused = false;
  el.addEventListener('load', () => (refused = !pageIn(el)));
  while (performance.now() - start < patience && !refused) {
    if (pageIn(el)?.readyState === 'complete') break;
    await wait(80);
  }
  return pageIn(el);
}

/** Opens the page and puts the probe into it. Fails when the website keeps both out. */
export async function openSheet(el: HTMLIFrameElement, url: string, base: string): Promise<Sheet> {
  el.src = url;
  let page = await settled(el, 15_000);
  if (!page) {
    // Some websites don't want to be shown in a frame, not even in one of their own. Their file can still be read here.
    const html = await (await fetch(url, { credentials: 'include' })).text();
    const home = `<base href="${url.replace(/"/g, '%22')}">`;
    el.srcdoc = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (head) => head + home) : home + html;
    await wait(200);
    page = await settled(el, 15_000);
  }
  if (!page) throw new Error('This website can’t be opened a second time.');

  const win = el.contentWindow as Window & { __site?: Probe };
  Object.defineProperty(win, 'screen', { configurable: true, value: PHONE });
  // Colours and sizes are read right after they change, so nothing may take its time.
  const calm = page.createElement('style');
  calm.textContent = 'html { scrollbar-width: none !important; scroll-behavior: auto !important } html::-webkit-scrollbar { display: none !important } *, *::before, *::after { transition: none !important }';
  page.head.append(calm);
  await new Promise<void>((done) => {
    const script = page.createElement('script');
    script.charset = 'utf-8';
    script.src = `${base}probe.js`;
    script.onload = () => done();
    script.onerror = () => done();
    page.head.append(script);
  });
  if (!win.__site) throw new Error('This website doesn’t let other scripts in.');
  // Pages that build themselves get a moment to finish.
  for (let i = 0; i < 12 && page.body.innerText.trim().length < 20; i++) await wait(300);
  return { el, win, probe: win.__site };
}
