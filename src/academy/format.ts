/** Cairo time is fixed on the page, because students may be in Egypt or Kuwait. */
export const showDate = (startsOn: string, locale: string) =>
  new Date(`${startsOn}Z`).toLocaleString(locale === 'en' ? 'en-GB' : locale, {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export const showMoment = (at: number, locale: string) =>
  new Date(at).toLocaleString(locale === 'en' ? 'en-GB' : locale, {
    timeZone: 'Africa/Cairo',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });

export const showPrice = (amount: number) => `EGP ${amount.toLocaleString('en')}`;
