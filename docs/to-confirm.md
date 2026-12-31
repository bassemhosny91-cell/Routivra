# Not confirmed yet

Bassem fills in the last column. Claude Code keeps each value `null` in `src/config/site.ts` until then.

## Needed before launch

| Item | Now in the design | Status | Confirmed value |
| --- | --- | --- | --- |
| Company name | ROUTIVRA | Name and trademark check not done | |
| Domain | None | Registered at Hostinger. The name check is still open | routivra.org |
| Business email | [YOUR BUSINESS EMAIL] | Missing | |
| WhatsApp number | [YOUR NUMBER] | Missing | |
| Phone number to call | None | Asked for by Bassem on 23 December 2026. Missing | |
| Company address | None | Given by Bassem on 31 December 2026. Shown on the Contact page and in the footer | Galleria Moon Valley, Cairo, Egypt |
| Instagram page address | None | Asked for by Bassem. Missing | |
| Facebook page address | None | Asked for by Bassem. Missing | |
| Working and support hours, with time zone | [YOUR WORKING HOURS] | Missing | |
| Where contact messages are sent | None | Not chosen. Suggested: to the business email, through Hostinger | |
| Privacy, terms and refund text | None | Needs legal text | |
| Reply time, urgent | 2 support hours | Draft | |
| Reply time, important | 4 support hours | Draft | |
| Reply time, normal | Next working day | Draft | |
| Change requests | Planned within 2 working days | Draft | |
| Results review | Every quarter | Draft | |
| Essential, Professional, Enterprise prices | From USD 250, 500 and 1,000 a month | From the business plan, marked there as test prices. Once confirmed, enter them in the admin console under **Services** | |
| Standard NOC price | From USD 150 a month, up to 25 devices | A guess | |
| Server monitoring for Windows and Linux | Offered | Bassem's server experience not confirmed | |
| Legal checks | None | Bassem confirms they are finished before anything is public | |

While reply times are `null`, hide the reply-time table in a production build. While a price is `null`, show "Ask for a price".

## Needed before the academy opens

| Item | Now in the design | Status | Confirmed value |
| --- | --- | --- | --- |
| Use of the word "Academy", and any training licence | ROUTIVRA Academy | Ask an Egyptian adviser | |
| Email workshop price | EGP 600, USD 25 outside Egypt | A guess | |
| Firewall course price | EGP 3,000, USD 120 outside Egypt | A guess | |
| First workshop date | [YOUR DATE] | Missing | |
| Teaching language | Arabic, with English slides | Assumed | |
| Recording access | 30 days | Draft. The site does not end access by itself yet | |
| How students pay | InstaPay | Chosen by Bassem on 23 December 2026. The link itself is missing: add it in the admin console | InstaPay |
| Online payment | XPay | Chosen by Bassem on 29 December 2026. Built with test mode first. Before real payments: XPay's approval of the account, live keys, and the refund text | |
| How students outside Egypt pay | None | Open. InstaPay needs an Egyptian bank account or wallet. Ask XPay whether foreign cards are accepted | |

Course prices, dates, the InstaPay link and the XPay keys are set in the admin console, not in `src/config/site.ts`.

If these are open at launch, build the Academy page with a waiting list and no prices.

## Wording on the pages to check

These lines come from the approved design. Bassem has not yet said that they are right.

| Page | Line | Question | Answer |
| --- | --- | --- | --- |
| Home, About | "23" and "A university domain and its 22 subdomains" | Fine to publish, or could someone recognise the client? | |
| About | "including banking and managed services" | Fine to publish? | |
| Academy | "Ask for an invoice when you reserve your seat" | Can you issue invoices? | |
| Services, IT partners | The named products | Will you take paid work on all of them? | |
| Managed services, NOC monitoring | Support by phone, WhatsApp or email | Will you take phone calls? | |
| NOC monitoring | A separate check on the monitoring system | Is it in place? | |
| Managed services | "We keep copies of your device configurations and check that they are complete" | Will you do this for every plan? | |
| Managed services | "supply the technical evidence and follow it until it is closed" (vendor support cases) | Will you do this for every plan? | |
| NOC monitoring | "We record who to contact, in which order", and alert tuning in the first weeks | Is this how you will work? | |

## Website and email services

Prices, mailboxes and storage are set in the admin console under **Services**. Until then the page says "Ask for a price".

| Item | Now on the page | Status | Confirmed value |
| --- | --- | --- | --- |
| L1 support | Help with use and first checks | Draft wording | |
| L2 support | L1, plus hosting, domain, DNS, certificate and software update problems | Draft wording | |
| L3 support | L2, plus changes, issues and bugs | Asked for by Bassem. Limits, such as hours a month, are open | |
| Email package names | Starter, Business, Advanced, Enterprise | Draft, editable in the console | |
| Storage | For the whole package, not each mailbox | Assumed | |
| Support for email clients | Every email package can open P1, P2 and P3 tickets | Assumed | |
| Products used for the cloud WAF, email security, sandboxing and hosting | Not named | Not chosen. Check that they do what the page says, and that they may be resold | |

## Leave off the site

- FortiWeb: hands-on experience not confirmed.
- Bassem's Cisco certification: exact title and date not confirmed.
- Names of employers and clients.
- An engineer on call 24/7: no night or weekend cover yet.

## Confirmed by Bassem

- On 23 December 2026: Bassem asked for ISE, ACI, voice, DNA and the rest of the experience in the profile he sent. Keep that profile out of this repository.
- On 23 December 2026: the site names no person and speaks as a company. The photo is no longer needed.
- On 23 December 2026: client support with tickets. NOC only opens P3 tickets to add devices. The other packages open P1, P2 and P3. Emails go to and from `managedservices@routivra.org`. Clients hear about every comment and when a ticket is resolved or closed.
- Hotline and WhatsApp for urgent support: a sample number shows until the real ones are added in the admin console, under Clients.
- Cisco ACI: Bassem named it, but it is not in his profile. List it as a platform only, with no claims about past ACI work, until he describes it.
- Cisco DNA: in the profile as a platform only.
- The Route map look.
- On 23 December 2026: fuller, more formal text on Home, Services, Managed services, NOC monitoring and About. It replaces the wording in `design/pages`. The look stays the same.
- On 23 December 2026: student accounts, paid videos, booking and the admin console are built into this site, not on a separate course platform. This replaces the course platform advice in `CLAUDE.md`.
- On 23 December 2026: free videos on YouTube, paid videos on a protected video service, and managed cloud hosting. Later the same day he chose Hostinger, `routivra.org`, and a public GitHub repository.
