import { env } from '../academy/env';
import { site } from '../config/site';
import type { Sender } from './notify';

export const sender = (url: URL): Sender => ({
  send: env.MAIL,
  team: site.supportEmail,
  company: site.companyName,
  origin: site.domain ?? url.origin,
});
