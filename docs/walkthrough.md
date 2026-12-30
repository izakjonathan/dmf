# Walking through Stagebook on sample data

Use Stagebook the way the venue, a band and a musician do, and look at every screen. The [browser tests](browser-tests.md) click through the main flow by themselves; this guide is for looking and judging. For the automated route scenario, see [isolated-booking-qa.md](isolated-booking-qa.md).

## Safety

- Local demo only. Never test on the live site or connect to the production database.
- Use invented names and `@example.test` addresses. Never a real CPR number, bank account or musician.
- Keep test scripts and pictures outside the repository.

## Start

```sh
npm ci
STAGEBOOK_DEMO=1 VERCEL_ENV=preview npx next dev -p 3100
node scripts/seed-demo-bookings.mjs      # in a second terminal
```

`VERCEL_ENV=preview` is what opens the artist directory on demo data. There is no sign-in. Data lives in memory, so a restart erases it, and running the script twice adds the bookings twice. If the script reports a refused booking, the fields have changed: update it from the schema in `app/api/bookings/route.ts`.

## The whole flow

Once at 390 px and once at 1440 px:

1. **Venue:** create a booking as not confirmed, then press Confirm booking. Nothing may be emailed before that.
2. **Band** (`/b/…`): fill in the show details and the number of musicians.
3. **Musician** (`/register/…`): register two musicians.
4. **Venue:** sign, then press Send contracts.
5. **Musician:** read the terms, open the PDF, sign.
6. **The night:** on the phone's first page, Today, mark one musician as played and one as absent.
7. **Payment:** record a payment. Only the musician who played and signed may be payable.
8. **After:** the booking is complete before it is paid, and the payment shows in Reports.

At each step ask: is the next action obvious, is anything typed twice, is a button hidden, does the text say "venue" and "musician", and does an error say what to do? Try one wrong input and one double click on every step that saves.

## Pictures

- 1440, 768 and 390 px, in light and dark. The theme is the `localStorage` key `stagebook-scheme` (`light` or `dark`).
- Wait for a booking name to appear and for `document.fonts.ready`, not for a fixed time.
- Take the "before" pictures before the first edit, with the same data as "after".
- Look at every picture, and collect console errors and failed requests.
- Compare each page with Today, the reference design in [app/CSS.md](../app/CSS.md).
- Emails: `MAIL_PREVIEW_DIR=/tmp/mails node --experimental-strip-types --test tests/mail-html.test.ts`

## Report

Send one or two combined before and after pictures. List findings in this order: blocks someone, slows someone down, looks wrong. Name the screen and the fix for each. Say what was not tested, normally real emails, a real iPhone and live data. If only an audit was asked for, change nothing. Stop the dev server afterwards.
