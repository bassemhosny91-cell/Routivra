/** The only topics the contact form accepts. Labels live with the contact page text. */
export const topics = [
  'health-check',
  'project-quote',
  'monthly-plan',
  'noc-monitoring',
  'partner-hours',
  'academy-course',
] as const;

export type Topic = (typeof topics)[number];

export const contactLink = (topic: Topic) => `/contact?topic=${topic}`;
