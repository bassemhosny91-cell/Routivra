/**
 * Every fact that is still open lives here, and only here.
 *
 * The list matches docs/to-confirm.md. A value stays `null` until Bassem
 * confirms it. While it is null:
 *   - `npm run dev` shows a yellow [TO CONFIRM: name] marker
 *   - a production build leaves the item out
 */

export interface Price {
  currency: 'USD' | 'EGP';
  amount: number;
}

export interface SiteFacts {
  /** Working name used in the approved design. See `nameCheckDone`. */
  companyName: string;
  /** Tickets are sent to this group, and support emails come from it. */
  supportEmail: string;
  /** true once the company name and trademark check is finished. */
  nameCheckDone: true | null;
  /** Full address, for example 'https://example.com'. */
  domain: string | null;
  email: string | null;
  /** International format, for example '+20...'. */
  whatsapp: string | null;
  /** The number to call, in international format. */
  phone: string | null;
  /** The company's place, as visitors read it. */
  address: string | null;
  /** Full address of the page, starting with 'https://'. */
  instagram: string | null;
  facebook: string | null;
  /** Include the time zone. */
  supportHours: string | null;
  /** How contact messages are delivered. Set it only after /api/contact works. */
  contactDelivery: string | null;
  /** true once the legal text is supplied. */
  legalTextReady: true | null;
  /** true once Bassem says the legal checks are finished. */
  legalChecksDone: true | null;
  replyTimes: {
    urgent: string | null;
    important: string | null;
    normal: string | null;
    changeRequests: string | null;
  };
  /** How the sentence starts, for example 'Every quarter'. */
  resultsReview: string | null;
  /** Starting prices for each month. */
  prices: {
    essential: Price | null;
    professional: Price | null;
    enterprise: Price | null;
    /** Standard NOC also needs the number of devices the price covers. */
    standardNoc: (Price & { maxDevices: number }) | null;
  };
  /** true to offer Windows and Linux server monitoring, false to leave it off. */
  serverMonitoring: boolean | null;
  /** Course prices, dates and the InstaPay link are set in the admin console instead. */
  academy: {
    /** true once the word "Academy" and any training licence are cleared. */
    nameCleared: true | null;
    /** For example 'Arabic, with English slides'. */
    teachingLanguage: string | null;
    /** For example '30 days'. */
    recordingAccess: string | null;
  };
}

export const site: SiteFacts = {
  companyName: 'ROUTIVRA',
  supportEmail: 'managedservices@routivra.org',
  nameCheckDone: null,
  domain: 'https://routivra.org',
  email: null,
  whatsapp: null,
  phone: null,
  address: 'Galleria Moon Valley, Cairo, Egypt',
  instagram: null,
  facebook: null,
  supportHours: null,
  contactDelivery: null,
  legalTextReady: null,
  legalChecksDone: null,
  replyTimes: {
    urgent: null,
    important: null,
    normal: null,
    changeRequests: null,
  },
  resultsReview: null,
  prices: {
    essential: null,
    professional: null,
    enterprise: null,
    standardNoc: null,
  },
  serverMonitoring: null,
  academy: {
    nameCleared: null,
    teachingLanguage: null,
    recordingAccess: null,
  },
};
