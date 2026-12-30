# ROUTIVRA website

How to run the site on your computer, change it, and publish it.

You can also ask Claude Code to do any of these steps. Open this folder in Claude Code and say what you want in plain words.

- [Run it on your computer](#run-it-on-your-computer)
- [Change text](#change-text)
- [Change prices, contact details and other facts](#change-prices-contact-details-and-other-facts)
- [Run the Academy](#run-the-academy)
- [Run website and email services](#run-website-and-email-services)
- [Login codes for the admin](#login-codes-for-the-admin)
- [Check it](#check-it)
- [Publish it](#publish-it)
- [After it is online](#after-it-is-online)
- [If something goes wrong](#if-something-goes-wrong)

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.23.4 or later. Run the commands in a terminal, inside this folder.

**The first time only**

1. Install the parts the site uses:

   ```bash
   npm install
   ```

2. Make a copy of the file `.env.example` and name the copy `.env`. Put a random text of 20 characters or more after `ADMIN_SETUP_CODE=`.

3. For the Academy, payment and admin pages, install [MariaDB Community Server](https://mariadb.org/download/) and run these lines in its command window. The other pages work without it.

   ```sql
   CREATE DATABASE routivra;
   CREATE USER routivra@localhost IDENTIFIED BY 'practice';
   GRANT ALL ON `routivra%`.* TO routivra@localhost;
   ```

   The site creates its tables by itself. This password is only for the practice database on your computer.

**Every time**

```bash
npm run dev
```

Open <http://localhost:4321> in Chrome, Edge or Firefox. If the terminal shows another address, use that one. Safari may refuse to keep you logged in on your own computer. Press Ctrl+C in the terminal to stop.

Yellow `[TO CONFIRM]` labels mark missing facts. Visitors never see them.

To try the admin console, open <http://localhost:4321/admin/setup> and enter your setup code. The practice database is separate from the real one, so you can add test courses and students safely. Paid videos can't be tried here, because they need Cloudflare Stream.

## Change text

The words are in `src/content/en/`, one file for each page. For example, the home page is `home.json`.

1. Open the file and change only the words between the quotation marks.
2. Leave the names on the left, the commas, and anything in curly brackets, such as `{company}`.
3. Save, and look at the page in your browser.

| File | What it holds |
| --- | --- |
| `common.json` | Menus and the bottom of every page |
| `shared.json` | Text used on more than one page, such as plans and the sample report |
| `web-email.json` | Websites and business email |
| `bill.json` | The page where a client pays a bill |
| `support.json` | Client support: login, tickets and messages |
| `student.json` | Login, booking, payment and video pages |
| `legal.json` | Privacy, terms and refunds (placeholders for now) |

Course titles and descriptions are not here. Change them in the admin console.

## Change prices, contact details and other facts

These are in one file: `src/config/site.ts`. `null` means "not confirmed yet", and the site then leaves that item out.

Look for the part that starts with `export const site`, and replace `null` with the value. Keep the comma at the end of the line.

| Item | How to write it |
| --- | --- |
| Email, WhatsApp, phone | `whatsapp: '+20...',` with the country code |
| Instagram, Facebook | `instagram: 'https://...',` |
| Monthly plan price | `essential: { currency: 'USD', amount: 250 },` |
| NOC price | `standardNoc: { currency: 'USD', amount: 150, maxDevices: 25 },` |
| A check that is finished | `legalChecksDone: true,` |

The amounts above only show how to write a price. They are not confirmed prices.

Leave `contactDelivery` as `null` until message delivery has been built and tested. Otherwise the contact form will look connected when it is not.

Write each confirmed value in `docs/to-confirm.md` too, so the list stays correct.

## Run the Academy

Log in at `/academy/login` with your admin account. The console opens by itself. These changes appear on the site at once, with no need to publish again.

**Open a course for booking**

1. **Pay setup**: connect XPay, add your InstaPay link, or both. For InstaPay, paste the payment link from the app, then open `/pay` and check that InstaPay shows your name. For XPay, see [Take online payments with XPay](#take-online-payments-with-xpay).
2. **Courses**, then **Edit**: enter the price in EGP. Without a price, the course shows a waiting list.
3. **Dates to book**: add each date as online or offline, with the number of seats. Times are Cairo time.

**Add videos**

- *Free courses and tutorials:* paste the YouTube address.
- *Paid courses:* upload the video in the Cloudflare dashboard, under Stream, and paste its video ID. The site then locks the video, so it plays only on `routivra.org` and only for students you confirmed. Until you save the lesson, the video is not locked, so do not share its Cloudflare address.
- To open one lesson of a paid course to everyone, tick **Free to watch**.

**Switch a way to pay on or off**

XPay and InstaPay each have their own button in **Pay setup**. Switching one off keeps its keys or link saved. A student who paid with InstaPay before you switched it off can still send the reference. When both are off, paid booking is closed.

**Confirm an InstaPay payment**

Payments through XPay need no action from you. They are confirmed by themselves.

1. Open **Payments**. A student who paid is under **To check**.
2. Find the payment in your InstaPay app. Compare the amount, booking code and reference.
3. Press **Confirm payment** only when the money has arrived. The student gets access at once.

An unpaid seat is held for 48 hours, then offered to others. **Remove access** reverses a confirmation. Refunds are made by you in InstaPay or the XPay dashboard, not by the site. After a refund, press **Remove access**.

**A student forgot the password**

Open **Students** and press **Make a password link**. Send the link only to the email or phone number on that account. It works once, for 24 hours.

## Take online payments with XPay

Students pay on XPay's own page. The site never sees card details, and sends XPay only the course title, the price and the booking code. A booking opens only after XPay confirms the payment and the amount, currency and booking code are right.

**Try it with the test keys**

1. In the XPay dashboard, open Developers and copy the **secret key** that starts with `sk_test_`. A restricted key works too, if it may write checkout sessions. The publishable key is not needed.
2. In the admin console, open **Pay setup**. Paste the key, enter a new code from your phone, and press **Check and save**. The site asks XPay whether the key works before it saves it.
3. Give a course a price and a date, and book it while you are logged in as the admin. In test mode only the admin sees the payment button.
4. Pay with the test card `5123 4500 0000 0008`, expiry `01/39`, CVV `100`. The booking opens, and **Payments** marks it as a test. Then remove its access and reject it, so that it does not keep a seat.

**Connect the messages from XPay**

XPay also tells the site directly about each payment. Without this, a payment is missed when the student closes the page early.

1. In the XPay dashboard, open Developers, then Webhooks, and add the endpoint `https://routivra.org/payments/xpay`.
2. Choose the events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`.
3. Copy the signing secret that starts with `whsec_`. XPay shows it once. Paste it in **Pay setup**.

**Take real money**

Do this after XPay has approved your account and your refund text is on the site. Switch the XPay dashboard to live, add the same endpoint again there, and save the `sk_live_` key and the new signing secret together. The API address stays the same. Make one small real payment and refund it.

**Good to know**

- Never send a key in a chat or an email. If a key was seen by someone, replace it in the XPay dashboard and save the new one.
- A student may choose to pay later with a number from XPay. The seat is then held until that number ends, for 7 days at most.
- **Payments** shows a pink note when a payment needs your decision, such as money that arrived for a cancelled booking.
- **Switch XPay off** closes it for new payments. Payments that were already started still count.

## Run client support

Clients register at `/support/register`. They cannot open tickets until you allow it.

1. Open **Clients** in the admin console. Check that the email really belongs to your client.
2. Choose the network, website and email packages the client has, set Access to **Can open tickets**, and save. NOC only opens P3 tickets to add devices to monitoring. The other packages open P1, P2 and P3.
3. New tickets are under **Tickets**. Write a comment, change the status, and save. The client gets an email for every comment, and when a ticket becomes resolved or closed.
4. The hotline and WhatsApp numbers for urgent support are at the bottom of **Clients**. Until you add them, clients see a sample number marked as not active.

A client's message opens a resolved ticket again. A closed ticket stays closed.

## Sell website, email and managed services

The public pages are `/web-email`, `/managed-services` and `/managed-services/order`. Everything on them that can change is in the admin console.

- **Services**: switch each service on or off, show or hide each package, and set names, prices, what a price covers, mailboxes and storage. An empty price shows "Ask for a price". With the website and email services off, the menu link disappears.
- **Requests**: every request and order from these pages, with a number such as `RQ-1001`. Set its status as you work on it. Delete closed requests you no longer need, because they hold personal details.
- **Clients**: after someone becomes a client, they register at `/support/register`, and you choose their services. They can open tickets only for those. "Creation and delivery" has no support, so it has no tickets.

**How a visitor pays**

1. Set a price under **Services**. **Order and pay** then appears on the order form, as long as XPay or InstaPay is on under **Pay setup**. A price in USD needs XPay, which charges the card in EGP. With an XPay test key, only you see the button.
2. The visitor pays the one-time price and the first month on a private bill page. Packages in two currencies cannot be paid for together.
3. An XPay payment marks the bill as paid by itself, and emails you and the client. An InstaPay payment waits under **Bills** until you press **Mark as paid**.

**Bills**

- Make a bill for agreed work, a request (**Make a bill** under **Requests**) or the next month (**Bill again**). The client pays from the link, without an account.
- The site never charges a client by itself. Bill each month yourself.
- **Cancel** closes the bill and its XPay page. If money still arrives, a note tells you to refund it. Refunds are made in XPay or InstaPay.
- To stop orders for one service but keep its prices, clear **Let visitors order and pay** under **Services**.

Switching a service off stops new requests only. Clients who already have it can still open tickets.

The text about each package is in `src/content/en/web-email.json`.

## Support emails

Emails come from the mailbox `managedservices@routivra.org`. Open **Email** in the admin console, type the mailbox password and a login code, and save. The site first tries the password on the mail server, so a wrong one is never saved. Then use **Send a test email**.

When you change the mailbox password in Hostinger, save the new one there too. The password is kept encrypted in the database, with the same key as the login codes. If that key is lost, type the password again. The environment variable `SMTP_PASSWORD` also works, but a password saved in the console comes first.

Without a password, tickets and requests still work and are saved, but nobody is emailed. The console marks the ones the team was not emailed about.

Files on tickets are kept in the database: up to 3 files per message, 5 MB each, and 200 MB per client.

## Login codes for the admin

The admin logs in with a password and then a 6-digit code from an authenticator app. Students and clients use only a password.

**Switch it on:** log in as admin. Scan the QR code with the app, type the code, and save the 10 backup codes. They are shown only once. Do this straight away on a new site, because the first person who logs in with the password connects their phone.

**Security** in the admin console makes new backup codes or connects another phone.

**The key.** The site makes a random key by itself and keeps it in the file `.routivra/otp-key` in the home folder of the hosting account, outside the website. Never share or delete this file, and copy it when the site moves to another server. You can use the environment variable `OTP_KEY` instead, with 32 characters or more, but only from the start: once the file exists, the file is used. `OTP_KEY_FILE` changes where the file is.

**Phone lost?** Choose "Phone lost? Use a backup code" when you log in. Then connect the new phone under **Security**.

**Phone and backup codes lost?** In Hostinger, open the site's database in phpMyAdmin, choose SQL, and run `DELETE FROM admin_otp;`. Then log in straight away and connect a phone. Anyone who can open your Hostinger account can do this, so keep two-step login on there.

## Check it

| Command | What it does |
| --- | --- |
| `npm test` | Tests the rules for booking, access, passwords and the contact form. Without MariaDB, the database tests are skipped |
| `npm run build` | Checks the code and builds the site |
| `npm run check:launch` | Says whether the site is ready to go public, and lists what is missing |

## Publish it

The site has been online at `routivra.org` since 23 December 2026, before everything was confirmed. `npm run check:launch` lists what is still open.

The site is made for your Hostinger plan, at `routivra.org`. Claude Code can do these steps through the Hostinger connector..

**The first time only**

1. In Hostinger, open Websites, choose `routivra.org`, and connect GitHub under Advanced, then Git.
2. Deploy the `Routivra` repository as a Node.js app with these settings:

   | Setting | Value |
   | --- | --- |
   | Branch | `main` |
   | Framework | Other |
   | Node.js version | 22 or 24 |
   | Build command | `npm run build` |
   | Output folder | `dist` |
   | Entry file | `server.mjs` |

3. Create a MySQL database for the site. Hostinger fills in `DATABASE_URL`.
4. Add the environment variable `ADMIN_SETUP_CODE` with a new random text of 20 characters or more. Do not reuse the practice one.
5. Open `/admin/setup` on the live site straight away and create your admin account. The setup page closes for good after that.
6. Connect your phone when the site asks for it, as [Login codes for the admin](#login-codes-for-the-admin) explains.
7. Test one real booking with a small payment.

**For paid videos**, buy Stream storage in Cloudflare and create an API token with one permission: Account, Stream, Edit. In Hostinger, add the environment variables `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_STREAM_TOKEN`, keep the others as they are, and redeploy. Then test one paid video: it must play for a confirmed student, and its direct address in Stream must not play.

**Every time after that**

Once Hostinger is connected to GitHub, every change uploaded to the `main` branch goes live by itself. Run `npm run check:launch` before you upload.

**Let search engines find the site**

Every page is hidden from search engines on purpose. When you decide the site is ready, remove the line with `name="robots"` from `src/layouts/Base.astro` and publish again.

## After it is online

- **Protect the admin account.** Use a long password that you use nowhere else, and turn on two-step login at Hostinger and GitHub.
- **Backups.** Look in Hostinger under Backups to see how often your plan saves the files and the database. Ask Claude Code for help before you restore, because newer bookings are lost.
- **Student data.** The database holds names, emails, phone numbers and bookings. Keep that in mind for the privacy text, and give nobody else the Hostinger login.
- **Updates.** Every month or two, ask Claude Code to update the site's parts and run all checks.
- **GitHub.** The repository is public, so anyone can read everything in it. Never put passwords, student details or private notes there.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| The Academy page shows an error on your computer | Check that MariaDB is running and that `.env` exists, then start the site again |
| `/admin/setup` says the page does not exist | An admin account already exists, or the setup code is missing or under 20 characters. After changing it, restart the site |
| A page stops working after a text change | Look for a missing quotation mark or comma. `npm run build` shows the file and line |
| A paid video says it cannot be played | Check in Cloudflare Stream that the video is still there and has finished processing |
| The admin login says the code is not right | Wait for the next code, and check that the time on the phone is set automatically. After 5 wrong tries, wait 15 minutes |
| "Paid booking is closed" | Set up InstaPay or XPay under **Pay setup** in the admin console, and check that it is switched on |
| A student paid online, but the booking is not open | Open **Payments** and press **Check with XPay** next to the booking |

## Where things are

| Place | What is there |
| --- | --- |
| `docs/to-confirm.md` | Facts that are still open |
| `design/` | The approved design |
| `src/views/`, `src/pages/` | The pages |
| `src/academy/` | Accounts, booking and video rules |
| `src/payments/` | Online payment through XPay |
| `migrations/` | The database tables |
| `server.mjs` | Starts the site on Hostinger |
