# ROUTIVRA website

How to run the site on your computer, change it, and publish it.

You can also ask Claude Code to do any of these steps. Open this folder in Claude Code and say what you want in plain words.

- [Run it on your computer](#run-it-on-your-computer)
- [Change text](#change-text)
- [Change prices, contact details and other facts](#change-prices-contact-details-and-other-facts)
- [Run the Academy](#run-the-academy)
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

2. Create the practice database:

   ```bash
   npm run db:local
   ```

3. Make a copy of the file `.dev.vars.example` and name the copy `.dev.vars`. Open it and put a random text of 20 characters or more after `ADMIN_SETUP_CODE=`.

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
| Your photo | Put the photo in the `public` folder, then `founderPhoto: '/bassem.jpg',` |
| A check that is finished | `legalChecksDone: true,` |

The amounts above only show how to write a price. They are not confirmed prices.

Leave `contactDelivery` as `null` until message delivery has been built and tested. Otherwise the contact form will look connected when it is not.

Write each confirmed value in `docs/to-confirm.md` too, so the list stays correct.

## Run the Academy

Log in at `/academy/login` with your admin account. The console opens by itself. These changes appear on the site at once, with no need to publish again.

**Open a course for booking**

1. **InstaPay link**: paste the payment link from your InstaPay app. Then open `/pay` and check that InstaPay shows your name.
2. **Courses**, then **Edit**: enter the price in EGP. Without a price, the course shows a waiting list.
3. **Dates to book**: add each date as online or offline, with the number of seats. Times are Cairo time.

**Add videos**

- *Free courses and tutorials:* paste the YouTube address.
- *Paid courses:* upload the video in the Cloudflare dashboard, under Stream, and paste its video ID. The site then locks the video, so it plays only for students you confirmed.
- To open one lesson of a paid course to everyone, tick **Free to watch**.

**Confirm a payment**

1. Open **Payments**. A student who paid is under **To check**.
2. Find the payment in your InstaPay app. Compare the amount, booking code and reference.
3. Press **Confirm payment** only when the money has arrived. The student gets access at once.

An unpaid seat is held for 48 hours, then offered to others. **Remove access** reverses a confirmation. Refunds are made by you in InstaPay, not by the site.

**A student forgot the password**

Open **Students** and press **Make a password link**. Send the link only to the email or phone number on that account. It works once, for 24 hours.

## Check it

| Command | What it does |
| --- | --- |
| `npm test` | Tests the rules for booking, access, passwords and the contact form |
| `npm run build` | Checks the code and builds the site |
| `npm run check:launch` | Says whether the site is ready to go public, and lists what is missing |

## Publish it

**Publishing makes the site public. Do it only when `npm run check:launch` lists nothing but the database ID.**

The site is made for Cloudflare. These steps were rehearsed without an account, so go through them with Claude Code the first time.

**The first time only**

1. Create a Cloudflare account and turn on two-step login. The Workers Paid plan is needed, because checking passwords takes more computing time than the free plan allows. Paid videos also need Cloudflare Stream. Check the current prices first.
2. Add your domain to the Cloudflare account, and write it in `src/config/site.ts` as `domain: 'https://...',`.
3. Connect this computer to the account:

   ```bash
   npx cf auth login
   ```

4. Create the real database:

   ```bash
   npx cf d1 create --name routivra-academy
   ```

   Copy the ID it shows (`uuid`) into `cloudflare.config.ts`, in place of the ID after `databaseId =`. The ID is not a secret. Your practice database starts empty again after this, so run `npm run db:local` once more.

5. Prepare the real database:

   ```bash
   npm run db:live
   ```

6. Create a file named `.secrets` with one line, `ADMIN_SETUP_CODE=` and a new random text of 20 characters or more. Do not reuse the practice one. Then publish:

   ```bash
   npm run check:launch
   ```

   ```bash
   npx cf deploy --secrets-file .secrets
   ```

7. Open `/admin/setup` on the live site straight away and create your admin account. The setup page closes for good after that. Delete the `.secrets` file.

8. Test one real booking with a small payment. Then test one paid video: it must play for a confirmed student. Its direct address in Cloudflare Stream must not play.

**Every time after that**

```bash
npm run publish:site
```

It runs the launch check first and stops if something is missing. If a file was added to the `migrations` folder, run `npm run db:live` before it.

**Let search engines find the site**

Every page is hidden from search engines on purpose. When you decide the site is ready, remove the line with `name="robots"` from `src/layouts/Base.astro` and publish again.

## After it is online

- **Protect the admin account.** Use a long password that you use nowhere else. Cloudflare Access can add a second login step in front of `/admin`.
- **Backups.** Cloudflare can take the database back to any minute of the last 30 days on the paid plan (7 days on the free plan). Ask Claude Code for help before you restore, because newer bookings are lost.
- **Student data.** The database holds names, emails, phone numbers and bookings. Keep that in mind for the privacy text, and give nobody else the Cloudflare login.
- **Updates.** Every month or two, ask Claude Code to update the site's parts and run all checks.
- **GitHub.** If you put this project on GitHub, make the repository private.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| The Academy page shows an error on your computer | Run `npm run db:local`, then start the site again |
| `/admin/setup` says the page does not exist | An admin account already exists, or the setup code is missing or under 20 characters. After changing `.dev.vars`, restart the site |
| A page stops working after a text change | Look for a missing quotation mark or comma. `npm run build` shows the file and line |
| A paid video says it cannot be played | Check in Cloudflare Stream that the video is still there and has finished processing |
| "Paid booking is closed" | Add the InstaPay link in the admin console |

## Where things are

| Place | What is there |
| --- | --- |
| `docs/to-confirm.md` | Facts that are still open |
| `design/` | The approved design |
| `src/views/`, `src/pages/` | The pages |
| `src/academy/` | Accounts, booking, payment and video rules |
| `migrations/` | The database tables |
