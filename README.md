# Stagebook

Stagebook runs one venue's live-music bookings from request to payment: the booking, the band's lineup, DMF musician contracts, attendance on the night, payment records, and the reports to SKAT, Københavns Kommune and the accountant.

It is one site, at `/`, for every screen:

- **On a phone** it opens on Today: tonight's running order, confirming who played, how many tickets were sold, and the coming shows.
- **On a computer** it opens on Today: what needs the venue, tonight's acts and payments. The running order with bar sales and the result of a night is only here.

Bookings, calendar, payments, contracts, musicians, venue settings and reports are the same pages on both. `/control` forwards old links.

Bands and musicians get private links: the band page `/b/<token>` (lineup, details, what's left, night sheet) and the contract page `/r/<token>` (sign with a typed name).

## The flow

1. **Request.** The booker creates a booking: act, date, start and end, band contact, fee per musician, ticket price, notes for the band. A booking can be saved as not confirmed: it shows on the calendar as a possible booking and nothing is emailed. One click on **Confirm booking** starts the rest. Once confirmed, Stagebook emails the contact a link to the band page.
   The band can add its own picture on the band page; until then the booking shows a gradient made for it.
2. **Contract.** Each musician joins from the band link with their own details and bank account (payment is by bank transfer only). A person living in Denmark must give a CPR number; a business gives its CVR, whether it is a sole trader or a company, and whether a sole trader charges VAT; someone living abroad gives their country. Gender is optional. When the lineup is complete, the venue reviews and signs, then presses **Send contracts** to email each musician their contract. Musicians can sign before the show.
3. **Show.** On the night, staff confirm which musicians played and enter tickets sold. Exceptions need a note. A musician who did not play can no longer sign and is not paid.
4. **Payment.** The venue pays musicians who played and signed by bank transfer, as usual, and records each payment in Stagebook. A payment to a Danish-resident person can't be recorded without their CPR number. Every payment record gets a voucher number, `SB-YYYY-NNNN`.

Booking complete (contracts signed) and payment complete are separate states.

## Reports

All reports come from what the booking and payment flow records. Nothing is imported.

- **SKAT (eIndkomst).** Tax reporting suggests a treatment per payment from the musician's details: B-income on the CPR, sole trader for the accountant, company invoice, or living abroad for the accountant. The SE number in Venue settings is the payer. Today shows open months and their deadlines: the 10th of the next month, the 17th for December, moved off weekends. The eIndkomst file is the only export that contains CPR numbers.
- **Accountant.** Tax reporting → Payment records → **Accountant ledger** downloads a CSV for a year or month: one row per payment record by voucher number, voided ones included, with tax treatment, SKAT status and bank reference. Headers are in Danish to match the accountant's workbook.
- **Result per night (own use only).** On a night in the running order and in Reports → Nights: ticket income, bar sales and musician fees, before drinks, staff and other costs. Bar sales are never part of the reports to authorities or the accountant.
- **Københavns Kommune (honorarium support).** Reports → Copenhagen: the grant case, a review per concert (clips used and who received them, ticket price, entrance income, honoraria), the half-year and final-settlement workbooks, and a printable concert programme in Danish. Clip genders come from the musicians' own answers.

## Architecture

- Next.js 16 (App Router, Turbopack), React 19, TypeScript, Zod. Hosted on Vercel in `fra1`.
- Neon Postgres over HTTP. Each venue's workspace is one AES-256-GCM encrypted JSON envelope in `stagebook_workspace.state`, saved with a revision compare-and-swap. CPR and bank details live in the separate `payouts` table under a separate key. The `audit` table is insert-only. Row-level security scopes every query to one venue.
- One shared admin login for both sites. Changing the password, or signing out other devices, ends every other session.
- Email goes through a durable outbox: Vercel Queues wakes the sender after each change and a daily cron sweeps reminders. Providers: iCloud SMTP or Resend.

Code layout: routes in `app/`, UI in `components/`, domain logic in `lib/` (`model.ts`, `bookings.ts`, `workspace-postgres.ts`, the reporting modules), schema in `db/`, tests in `tests/`.

## Setup

1. Apply `db/workspace/001`–`006` in order as a schema administrator. See [db/control/README.md](db/control/README.md) for the control directory.
2. Set the variables in [.env.example](.env.example) in Vercel. Required: `STAGEBOOK_STORAGE=postgres`, `STAGEBOOK_WORKSPACE_DATABASE_URL`, `STAGEBOOK_WORKSPACE_KEY`, `STAGEBOOK_PAYOUT_KEY`, `STAGEBOOK_BOOKING_SIGNING_SECRET`, `STAGEBOOK_APP_ORIGIN`, `AUTH_SECRET`, `CRON_SECRET` and the mail settings.
3. Deploy. The production branch is `stagebook-control-production`; it deploys on push.

[docs/postgres-migration.md](docs/postgres-migration.md) covers roles, key rotation, mail, retention and operations.

## Development

```sh
npm ci
STAGEBOOK_DEMO=1 npm run dev      # in-memory test workspace with synthetic data
npm run verify                    # all tests, production build
npm run test:browser              # the booking flow and every page in a real browser (after a build)
```

The test workspace resets on restart and simulates email. Run `npm run verify` before every push. The project rules for contributors, including Claude, are in [CLAUDE.md](CLAUDE.md).

## Privacy and retention

Registration forms require acknowledging the privacy notice; the version and time are stored. CPR and bank details are shown masked; revealing them is audited. Retention runs through `/api/workspace-retention` and stays off until `STAGEBOOK_RETENTION_ENABLED=1`; confirm the period (5 years assumed) with the accountant first.

The original Danish DMF contract is [public/legal/DMF_Standardkontrakt.pdf](public/legal/DMF_Standardkontrakt.pdf). The sentence saying the Danish original prevails is awaiting review by DMF or a lawyer.
