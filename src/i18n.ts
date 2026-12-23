import en from './content/en/common.json';

/**
 * To add Arabic later: add src/content/ar/, register it here,
 * and create the pages under src/pages/ar/.
 */
export const locales = {
  en: { dir: 'ltr', common: en },
} as const;

export type Locale = keyof typeof locales;
export type Section = 'company' | 'academy';
/** Colour of the band behind the header and hero. */
export type Tone = 'aqua' | 'yellow' | 'navy' | 'violet';
