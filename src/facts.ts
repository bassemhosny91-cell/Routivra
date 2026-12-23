import { site } from './config/site';
import { locales, type Locale } from './i18n';

/** A fact from src/config/site.ts that fills the {token} in a line of text. */
export interface Fact {
  /** null while unconfirmed. */
  value: string | null;
  /** Name shown in the [TO CONFIRM] marker. */
  name: string;
  /** Wording for the built site while the fact is unconfirmed. */
  textWithoutFact: string;
}

export interface Step {
  title: string;
  text: string;
  fact?: Fact;
}

/** Extra words that are only true if server monitoring is offered. */
export function serverFact(text: string, words: string): Fact {
  return {
    value: site.serverMonitoring === null ? null : site.serverMonitoring ? words : '',
    name: 'server monitoring',
    textWithoutFact: text.replace(/\{\w+\}/, ''),
  };
}

export function takeoverSteps(locale: Locale): Step[] {
  return locales[locale].shared.takeoverSteps.map(({ title, text, textWithoutFact }) => ({
    title,
    text,
    fact: textWithoutFact
      ? { value: site.resultsReview, name: 'results review', textWithoutFact }
      : undefined,
  }));
}
