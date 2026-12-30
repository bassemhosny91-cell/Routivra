# Hosting

Bassem chose Hostinger on 23 December 2026, and approved publishing the unfinished site the same day. The Unlimited plan and the domain `routivra.org` are already on his account.

| What | Where | Extra cost |
| --- | --- | --- |
| Site, student login and booking | Hostinger, as a Node.js app | None: every web plan includes Node.js |
| Student accounts and bookings | Hostinger MySQL | None: included in the plan |
| Online payment | XPay, set up in the admin console | XPay's own fees. Ask XPay for your rates |
| Free videos | YouTube | None |
| Paid videos, when the first lesson is recorded | Cloudflare Stream | $5 a month for each 1,000 minutes stored, $1 for each 1,000 minutes watched |

The Stream prices were read from Cloudflare's documentation on 23 December 2026, in US dollars before tax. Check them again before you buy.

Example: 10 hours of paid video, watched in full by 30 students, costs $5 a month to store and $18 in total to watch.

## Support email

1. In hPanel, open Emails and switch on the email that comes with the hosting plan for `routivra.org`.
2. Create the mailbox `managedservices@routivra.org`. Add a forwarder for each team member. Each person confirms it once.
3. In the site's admin console, open **Email**, save the mailbox password, and send a test email. The server is `smtp.hostinger.com`, port 465, unless `SMTP_HOST` and `SMTP_PORT` say otherwise.
4. Open a test ticket and check that both emails arrive.
