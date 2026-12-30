import { site } from './config/site';
import about from './content/en/about.json';
import academy from './content/en/academy.json';
import bill from './content/en/bill.json';
import common from './content/en/common.json';
import contact from './content/en/contact.json';
import home from './content/en/home.json';
import itPartners from './content/en/it-partners.json';
import legal from './content/en/legal.json';
import managedServices from './content/en/managed-services.json';
import nocMonitoring from './content/en/noc-monitoring.json';
import notFound from './content/en/not-found.json';
import services from './content/en/services.json';
import shared from './content/en/shared.json';
import support from './content/en/support.json';
import student from './content/en/student.json';
import webEmail from './content/en/web-email.json';

/**
 * To add Arabic later: add src/content/ar/, register it here,
 * and create short pages like src/pages/index.astro under src/pages/ar/.
 */
export const locales = {
  en: {
    dir: 'ltr',
    common,
    shared,
    home,
    services,
    managedServices,
    nocMonitoring,
    itPartners,
    webEmail,
    bill,
    academy,
    student,
    support,
    about,
    contact,
    legal,
    notFound,
  },
} as const;

export type Locale = keyof typeof locales;
export type Section = 'company' | 'academy';
/** Colour of the band behind the header and hero. */
export type Tone = 'aqua' | 'yellow' | 'navy' | 'violet';

/** Puts the company name from src/config/site.ts into a line of page text. */
export const withCompany = (text: string) => text.replaceAll('{company}', site.companyName);

/** Fills {tokens} in a line of page text. */
export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (token, name) => String(values[name] ?? token));
