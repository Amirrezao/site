/**
 * What the bookmark loads into somebody's page. It is one file with a fixed name, so a bookmark
 * that was saved once always brings the newest version.
 */
import { fit } from './room';

const home = new URL(/* @vite-ignore */ './', import.meta.url).href;
const start = (): void => void fit(location.href.split('#')[0]!, home);

(window as unknown as { __siteFit: () => void }).__siteFit = start;
start();
