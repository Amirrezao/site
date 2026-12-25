import config from '../../web/site.config.json';
import type { Env } from './index';

/** The address of the website that belongs to this server, with a slash at the end. */
export const homeOf = (env: Env): string => (config.address.startsWith(`${env.SITE_ORIGIN}/`) ? config.address : `${env.SITE_ORIGIN}/`);
