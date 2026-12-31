# ROUTIVRA website

Build the public website for ROUTIVRA, a network and security company. The site must get visitors to ask for a project quote, a monthly plan or engineering hours.

Do not name a country, a region or a company size as the market on any page. Do not offer a firewall health check as a service; Bassem removed it on 31 December 2026. Practical notes, such as Cairo time and the InstaPay bank rule, may stay.

The design is approved. Rebuild it as a real site; do not redesign it.

## Read first

- `docs/to-confirm.md`: facts that are not settled. Read it before writing any text.
- `design/pages/*.html`: the approved pages. They are the source for wording, layout, colours and drawings.
- `design/screens/*.png`: each page at 1280 px and 390 px wide. Compare your work with these.
- `design/tokens.css`: colours, type and spacing.

## Hard rules

1. Never invent a fact. No made-up clients, testimonials, numbers, certifications, partner status, addresses, phone numbers or prices.
2. Anything listed in `docs/to-confirm.md` comes from `src/config/site.ts`, never typed into a page. Unconfirmed values stay `null` there. In development, show a visible `[TO CONFIRM: name]` marker in their place.
3. Never promise a person answers 24/7. The approved wording is "24/7 automated monitoring, with engineer response during support hours". Full NOC stays marked "not available yet".
4. Do not mention any personal certification until it is confirmed. FortiWeb is confirmed as a course topic only (Bassem, 1 January 2027), not as a service.
5. Do not name the founder's employers, past employers or clients.
6. Name vendor products in plain text only. No vendor logos, no "partner" or "authorised" wording, and no vendor names in course titles.
7. The sample monthly report must keep its "Sample report" label.
8. Do not buy a domain, create paid accounts, deploy publicly or remove the no-index setting unless Bassem asks for that step.
9. Keep secrets in environment variables. Never commit them.
10. The site speaks as a company. No person’s name, photo, “founder” or “I” on any page. Past work is described as the team’s career experience, never as projects of ROUTIVRA.

## Build route

- Astro, latest stable release, with TypeScript and static output. Check the current Astro documentation before you set it up; do not rely on memory.
- Plain CSS with the custom properties in `design/tokens.css`. No UI kit and no CSS framework.
- Little or no browser JavaScript. The phone menu, the contact form and the questions on the Academy page are the only interactive parts.
- Font: Alexandria, self-hosted through `@fontsource-variable/alexandria`. It covers Latin and Arabic.
- Git from the first step, with small commits.

Why not WordPress: this site is mostly fixed pages, so a static site is faster, cheaper to host and has less to patch. If the academy later needs student accounts and recorded lessons, use a course platform beside this site instead of building one here.

## Pages

| Address | Design file | Main button |
| --- | --- | --- |
| `/` | `home.html` | See monthly plans |
| `/services` | `services.html` | Ask for a quote |
| `/managed-services` | `managed-services.html` | Ask about a plan |
| `/managed-services/order` | none, asked for by Bassem on 30 December 2026 | Order and pay, or send a request |
| `/bill/…` | none, asked for by Bassem on 30 December 2026 | Pay online |
| `/noc-monitoring` | `noc-monitoring.html` | Ask about monitoring |
| `/web-email` | none, asked for by Bassem on 28 December 2026 | Send a request |
| `/it-partners` | `it-partners.html` | Request engineering hours |
| `/academy` | `academy.html`, with a general heading since 31 December 2026 | See the courses |
| `/about` | `about.html` | Contact us |
| `/contact` | `contact.html` | Send message |
| `/privacy`, `/terms`, `/refunds` | none | Placeholder pages; Bassem supplies the legal text |

Also build a 404 page that links to Home and Contact.

Buttons that lead to `/contact` pass the topic, for example `/contact?topic=monthly-plan`, and the form preselects it. Reject unknown topics.

## Components to share

Header with navigation, footer, hero, cable-topped column, numbered cable steps, plan prices, sample report, button, and one component per hero drawing. Plan prices, steps and the report appear on more than one page, so keep each in one place.

## Design rules

- The look is called Route map: thick cable lines join sites, devices and steps. Keep the cables 16 units wide in drawings and 12 px on the page.
- Full-width colour bands. Content is at most 1160 px wide with 24 px side padding.
- Violet is the academy's main colour. Elsewhere it is an accent.
- Yellow buttons are for the page's main action. On a yellow band, use a navy button.
- No stock photos, gradients, shadows, or fade-in effects on scroll.
- No photo frame on About and Academy: the site shows a company, not a person.

### One change from the design

On phones the design wraps the navigation over three rows. Replace that with a labelled "Menu" button that opens the links. It must work with a keyboard and close with Escape.

## Contact form

- Fields and labels as in the design. Name, work email and message are required.
- Validate in the browser and again on the server. Add spam protection that does not need a puzzle.
- Until Bassem chooses where messages go, the form must say it is not connected. Never show a success message for a message that was not delivered.
- Do not store messages in the repository or in logs.

## Languages

English first. Set the project up so Arabic can be added at `/ar/` later:

- keep page text in content files, not scattered through components
- set `lang` and `dir` on every page
- use logical CSS properties such as `margin-inline-start`
- make sure the drawings still make sense when the layout is mirrored

Do not translate the site into Arabic without a review by Bassem.

## Quality bar

- Works from 360 px wide with no sideways scrolling.
- WCAG 2.2 AA: contrast, visible focus, real headings, labels, alternative text, 44 px touch targets.
- Lighthouse scores of 95 or more on all four measures, on Home, Managed services and Contact, in a production build.
- Unique title and description per page, a sitemap, and a sharing image made from the home drawing.
- No tracking or cookies unless Bassem asks for them.

## Launch check

Create `npm run check:launch`. It must fail if a `[TO CONFIRM` marker or `[YOUR` text is in the built site, if a required value in `src/config/site.ts` is `null`, or if an internal link is broken. Every page keeps a no-index tag until Bassem says the site is ready.

## Order of work

1. Set up the project, tokens, font, header, footer and `src/config/site.ts`. Show Bassem the result.
2. Build Home and compare it with both screenshots. Get Bassem's approval before the other pages.
3. Build Services, Managed services, NOC monitoring and IT partners.
4. Build Academy, About, Contact, the placeholder legal pages and 404.
5. Test the form, keyboard use, phone widths, links and Lighthouse.
6. Write `README.md`: how to run it, change text and prices, and publish it.
7. List what is still unconfirmed. Suggest hosting with current prices, and wait for approval before deploying.

After each step, run the build, look at the pages in a browser, and tell Bassem in plain language what changed and what you need. Bassem is a network engineer, not a web developer.
