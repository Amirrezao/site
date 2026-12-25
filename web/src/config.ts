import config from '../site.config.json';

export const site = config;

/** The server's address without a slash at the end, or an empty string while there is none. */
export const server = ((import.meta.env.VITE_SERVER as string | undefined) ?? config.server).trim().replace(/\/+$/, '');

/** Pictures of live reviews come from the server, pictures of samples come with the site. */
export const asset = (src: string): string => (src.startsWith('reviews/') ? `${server}/${src}` : `./${src}`);

export const calm = matchMedia('(prefers-reduced-motion: reduce)');
