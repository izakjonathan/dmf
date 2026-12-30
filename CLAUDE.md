# Stagebook (`stagebook-dmf`)

Venue bookings, musician contracts and payment records. One site at `/` for phone and computer. `/control` only forwards old links.

## Stack
- Next.js 16 (App Router, Turbopack), React 19, TypeScript 5, Zod 4, Node >= 22.
- Neon Postgres over HTTP, one shared admin login (`lib/server.ts`), nodemailer through a durable mail queue, Vercel Queues and Cron.
- Next.js 16 differs from older versions. Read the relevant guide in `node_modules/next/dist/docs/` before using an API you are unsure about.

## Guides: read before you start
- Releasing, previews or rolling back: `docs/release.md`.
- Testing by hand, screenshots or an audit: `docs/walkthrough.md`. `scripts/seed-demo-bookings.mjs` adds sample bookings to a local demo.
- Changing a screen or the booking flow: `docs/browser-tests.md`. Update the tests in `e2e/` in the same change.
- Anything that touches the production database, backups or keys: `docs/data-safety.md`.
- This repository is public. Never commit IDs, keys, real personal data, backup details or known weaknesses.

## Branches and deploys
- Production branch: `stagebook-control-production` (auto-deploys on push). `main` is an old, retired build; do not touch it.
- For risky work use a feature branch and test its Preview deployment. A Preview must never point at the production database: give it a Neon branch first.
- Neon project `Baros` is a separate project. Never touch it.

## Before every push
Run `npm run verify` (all tests, production build), then `npm run test:browser` (the booking flow and every main page in a real browser, on made-up data). Both must pass.
- In Zod 4 a `z.unknown()` field must be `.optional()` when the caller may leave it out, and ids use `z.guid()`.
- `next dev` and `next build` may generate `AGENTS.md`; do not commit changes to its managed block.

## Next.js 16 and build safety
- Always `await` dynamic `params`, `searchParams`, `cookies()` and `headers()`.
- Type all props and data from the database and APIs strictly. No unused variables, no unescaped characters in JSX, so `next build` passes on Vercel.
- Validate every request body, query and form input with `zod` at the route handler or server action.
- Database and secret access is server-only. Never import `lib/workspace-postgres.ts`, `lib/db`-style helpers or env secrets into a client component.

## Data and store access
- Booking data lives in an AES-256-GCM encrypted JSON envelope per venue (`stagebook_workspace.state`, revision compare-and-swap). Payouts are in the separate `payouts` table. The `audit` table is insert-only.
- The daily scheduled job saves a verified, encrypted copy to Vercel Blob (`lib/workspace-backup.ts`). The owner has the restore steps. Never log or email its contents.
- Go through the workspace store in `lib/` (`workspace-postgres.ts`, `demo-store.ts` for demo). Do not write ad hoc queries against `state`.
- SQL must be parameterized. Never concatenate user input into SQL.
- Row-level security is on and forced on all data tables except `scope`. The runtime role can only UPDATE `state`; only the seed script inserts. Never delete the `state` row.
- Production data changes are allowed by the owner but take a Neon backup branch first, and never run destructive SQL without an explicit instruction naming the target.

## Schema
- The schema lives in `db/` as numbered files (`db/workspace/NNN_*.sql`, `db/control/NNN_*.sql`) with tests beside them.
- Every table or column change gets a new numbered file, and the exact SQL to run in Neon is given to the owner in the hand-off. Do not edit an already applied file.

## Environment variables
- Keep `.env.example` current whenever a variable is added, renamed or removed, with a one-line comment.
- Claude never sees or writes secret values. If a secret is missing, name the variable so the owner adds it in Vercel.
- Confirm new variables are set in the right Vercel environments (Production, Preview, Development).

## Styling
- Global CSS: `app/foundation.css`, `app/screens.css`, `app/control.css`, `app/guest.css`, `app/taste.css`, imported in that order by `app/layout.tsx`. See `app/CSS.md` for the rules.
- Use the tokens `--text-*`, `--radius-*`, `--z-*` and theme colours; add no new one-off sizes, radii or hex values.
- Show visual changes to the owner (before/after screenshots at 1440, 768 and 390 px) before pushing.
- There is one `Dashboard`, at `/`, with the same pages everywhere. `useWide` (`components/useWide.ts`) picks which first page someone gets. Both are called Today: the night itself (`components/CalmTonight.tsx`, class `.pocket-desk`) on a phone, the office's overview (`CalmToday`) on a computer. The running order, bar sales and Result are for a computer only. It follows the light/dark switch. The pages bands and musicians open from an email (`/b`, `/register`, `/r`, `/night`) use the same blue design through `components/GuestSurface.tsx`, `GuestStage.tsx` and `app/guest.css`: phone first, following the phone's light or dark setting.
- Allo is the only typeface, on every page and in the contract PDF (`app/fonts/allo.ts`). Its weight, size and roundness for each kind of text are set in `app/foundation.css` (`--round`, 50 to 100). Emails name it too, but most mail apps show their own font.
- Emails: `lib/mail-html.ts` builds the designed version when an email is sent, beside the plain text in `mail.body`, which stays the source of its links. The picture is the band’s gradient from `/api/band-picture`; `public/mail` only serves emails sent before 23 December 2026. To see every email, run `MAIL_PREVIEW_DIR=/tmp/mails node --experimental-strip-types --test tests/mail-html.test.ts`.
- The workspace has one layout (`.calm-desk` in `app/control.css`): Today (`CalmToday` in `components/CalmPages.tsx`), the bookings board and dialogs in `components/CalmBookings.tsx`, and the running order in `components/CalmRunningOrder.tsx`. The Swiss glass redesign (branch `redesign/swiss-glass`) sets the colours, top bar and Today in the last block of `app/control.css`; glass is only for things that float. It must work in light and dark. The old classic layout was removed; its last version is kept on the branch `classic-control-2026-12-16`.

### Visual direction
Avoid generic AI aesthetics; make creative, distinctive choices within the rules above. If they conflict, the rules above win.
- Commit to a single dominant color with one sharp accent, using the existing theme variables.
- Never use purple-to-blue gradients on white backgrounds.
- No decorative artwork on general pages. The one exception is sign-in (`components/SignInStage.tsx`): a full-screen gradient behind one liquid glass card, because the glass needs something to bend. Everywhere else a picture stands for a band: its own, or its gradient (`components/BandPicture.tsx`), in one of ten colours picked from the booking (`tones` in `lib/band-gradient.ts`). Uploads go only through `lib/band-photo.ts`, which redraws every file and stores it in the private file store, named in `booking.photo`.
- One well-orchestrated page-load reveal beats scattered micro-interactions. Respect the reduced-motion rules in `app/foundation.css`.

## Product rules
- English only. Typed-name signing. One shared admin login.
- Flow: Request, Contract, Show, Payment. A booking may start as not confirmed (shown on the calendar, nothing emailed) until the venue presses Confirm booking. Venue signs first, then presses Send contracts; musicians can sign before the show. Attendance is confirmed on the night, and only musicians who played and signed are paid. Payments are made outside the app, by bank transfer only, and recorded in it.
- New contracts use the venue's own terms in `lib/contract-conditions.ts`. The signing page, the venue's signing dialog and the PDF (`lib/contract-pdf.ts`) all print that text. Never edit the text of a version that has been signed: add a new version. Contracts signed on the DMF terms keep them.
- Booking complete and payment complete are separate states.
- Result per night: tickets + bar sales - musician fees, all excl. VAT, for every act on a date. One calculation in `lib/night-result.ts`. Bar sales go in through `saveBarSales` and out only through `/api/night-results`, never with the workspace, on a phone or in a report to SKAT, the accountant or Copenhagen. An empty amount is not 0. Call it "Result", never profit.
- Dashboard (`components/Insights.tsx`, sums in `lib/insights.ts`): what sells and which nights are free, from the same calculation (`nightsSince`). A number nobody entered is left out of averages, and nothing is concluded from fewer than three shows. On a phone it leaves out bar sales and Result.
- Guides for new users: the text is in `lib/guides.ts`, the page is `components/Guide.tsx`. When a screen or a button name changes, update its guide in the same change.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
