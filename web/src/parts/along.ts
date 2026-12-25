/** Two more ways to take the agent along: as an app on the phone, and as a tool in a chat. */
import { server, site } from '../config';
import { copyButton, h, say } from './dom';

/** Chrome on phones hands out this event instead of offering the app by itself. */
interface InstallOffer extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
type Installer = Navigator & { install?: () => Promise<unknown> };

let offer: InstallOffer | null = null;
export const isApp = (): boolean => matchMedia('(display-mode: standalone)').matches || 'standalone' in navigator && navigator.standalone === true;

/** Keeps what was opened, for the times without a network. Only people with the app get this. */
export function keepOffline(): void {
  if (!import.meta.env.DEV) void navigator.serviceWorker?.register('./offline.js').catch(() => undefined);
}

/** Has to listen from the beginning, because the browser says it only once. */
export function listenForOffer(): void {
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    offer = event as InstallOffer;
    dispatchEvent(new Event('site-offer'));
  });
  addEventListener('appinstalled', () => {
    offer = null;
    keepOffline();
  });
  if (isApp()) keepOffline();
}

/** A link that another app has shared. On Android it usually arrives in the text, and not in the field for links. */
export function sharedLink(search: string): string {
  const given = new URLSearchParams(search);
  for (const key of ['url', 'text', 'title']) {
    const link = /https?:\/\/[^\s<>"']+/i.exec(given.get(key) ?? '')?.[0];
    if (link) return link.replace(/[.,;:!?)\]]+$/, '');
  }
  return '';
}

function onThePhone(): HTMLElement {
  const byHand = /iphone|ipad/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /mac/i.test(navigator.platform))
    ? 'In Safari, press Share and then Add to Home Screen.'
    : 'Your browser has it in its menu, under “Install” or “Add to Home screen”.';
  const how = h('p', { class: 'along-how', role: 'status' }, byHand);
  const button = h('button', { type: 'button', class: 'button', hidden: true }, `Install ${site.name}`);
  const ready = (): void => {
    const can = offer !== null || 'install' in navigator;
    button.hidden = !can;
    how.hidden = can;
  };
  ready();
  addEventListener('site-offer', ready);
  button.addEventListener('click', () => {
    const asked = offer ? offer.prompt().then(({ outcome }) => outcome === 'accepted') : (navigator as Installer).install!().then(() => true);
    asked.then((done) => {
      if (!done) return;
      keepOffline();
      button.hidden = true;
      how.hidden = false;
      how.textContent = `${site.name} is on your device now.`;
      say(how.textContent);
    }, () => {
      button.hidden = true;
      how.hidden = false;
    });
  });
  return h('div', { class: 'along-way' }, h('h3', {}, 'On your phone'),
    h('p', {}, server
      ? 'Put it on the home screen, and it opens like an app. On Android it also stands in the share menu: look at any page, press Share, and the page is on the table.'
      : 'Put it on the home screen, and it opens like an app. The shop you can break and the reports you have looked at stay with you, also without a network.'),
    button, how);
}

function inTheChat(): HTMLElement {
  const address = `${server}/mcp`;
  return h('div', { class: 'along-way' }, h('h3', {}, 'In your chat'),
    h('p', {}, 'Add this address as a connector in the chat assistant or the code editor you use, and ask it to review a page. The report opens right there, and the repairs can go straight into your code.'),
    h('code', { class: 'along-address' }, address),
    copyButton('Copy the address', () => address));
}

export function waysAlong(): Node[] {
  return [...(isApp() ? [] : [onThePhone()]), ...(server ? [inTheChat()] : [])];
}
