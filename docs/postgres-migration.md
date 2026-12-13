# Stagebook PostgreSQL migration

Desktop and Mobile share the existing Stagebook session. The PostgreSQL workspace is selected with `STAGEBOOK_STORAGE=postgres`. With that setting Stagebook fails closed if the operational database is unavailable. The Artist Directory continues to use its existing restricted connection.

The migration separates an immutable, encrypted source archive from the operational workspace. The operational row preserves the workspace format and revision used by booking and reporting logic. Payout records use a separate key and table. Revision checks commit updates, new payout references, and audit events together.

## Prepare a staging database

Apply the numbered migrations in `db/workspace/` as a schema administrator in an isolated database. Create non-owner login roles for the archive import, operational seed, and runtime. Map each login to the approved venue in its scope table. Grant `stagebook_migration_import` to the archive importer, `stagebook_workspace_seed` to a login named `stagebook_workspace_seed_<scope>`, and `stagebook_workspace_access` to a login named `stagebook_workspace_runtime_<scope>`. Keep the archive and seed logins outside Vercel.

Set the operational encryption keys `STAGEBOOK_WORKSPACE_KEY` and `STAGEBOOK_PAYOUT_KEY` to distinct random 32-byte hex values and retain them in the venue's protected backup. Configure the runtime with `STAGEBOOK_WORKSPACE_DATABASE_URL`. Keep the current `AUTH_SECRET`. Set a distinct random `STAGEBOOK_BOOKING_SIGNING_SECRET` in Vercel for new links. Keep the existing `GOOGLE_SCRIPT_SECRET` during the transition so older booking and receipt links can reach their normal expiry. Existing individual signing requests retain their original stored token hash. Reissue those requests in Stagebook when needed. Existing login hashes, booking UUIDs, verification records, and signed links come from the snapshot. The restricted runtime stores short-lived sign-in attempt counters in the database table installed by `005_login_throttle.sql` and the mail worker clears expired counters.

For iCloud, set `STAGEBOOK_MAIL_PROVIDER=icloud`, set `STAGEBOOK_MAIL_FROM` to the iCloud mailbox address, and store its Apple app-specific password in the Vercel secret `STAGEBOOK_ICLOUD_APP_PASSWORD`. SMTP uses Apple's port 587 with required STARTTLS. Alternatively, set `STAGEBOOK_MAIL_PROVIDER=resend`, `STAGEBOOK_MAIL_API_KEY`, and `STAGEBOOK_MAIL_FROM` for a verified Resend sender. Use `STAGEBOOK_MAIL_TEST_RECIPIENTS` to explicitly allow the staging inboxes. Vercel schedules `/api/workspace-mail` daily at 07:10 UTC. Set the Sensitive production `CRON_SECRET` so Vercel can authenticate the outbox and reminder worker. The authenticated request `/api/workspace-mail?check=1` checks iCloud SMTP authentication without sending email. Test the sender, the DMF attachment, delivery to actual staging inboxes, and worker cadence before switching production. Production uses the Vercel Queues `stagebook-mail` topic to continue delivery after interactive writes. The queue contains a signed wake-up message. Recipients, message text, and private links stay in the encrypted PostgreSQL outbox. The daily sweep covers reminders and missed wake-ups. Stagebook retries explicit temporary provider rejections with increasing delays. An unconfirmed send requires staff review and is never automatically resent. Control Overview shows queued messages, scheduled retries, and sends that need review. Use **Send queued email** to process eligible pending messages. An authenticated GET to `/api/workspace-mail?check=queue` checks production queue acceptance and records a callback diagnostic without reading the outbox or sending email. Verification is capped across the venue and sent messages keep their metadata with an empty body.

## Source and verification

Prepare one JSON object with the following fields from a consistent point in time.

- `workspace` is the canonical Stagebook state, with its revision and original booking, payment, contract, invite, musician, and member IDs. Include settings, password hash, mail state, and historical or voided entries.
- `payoutRecords` holds the restricted payout tab's rows. Map the original reference, musician ID, and parsed Details to `reference`, `musicianId`, and `details`. The detail fields are strings named `cpr`, `registration`, `account`, `iban`, and `mobilePayNumber`. Preserve leading zeroes, empty values, and historical versions. The importer refuses missing or misassigned references and inline legacy payout values. If the source has inline values, rehearse their existing separation procedure on an owner-only copy first.
- `archive.auditRows` holds the existing audit rows. `archive.reportTemplates` holds the original workbook or template bytes as `{ filename, bytesBase64 }`. Include each template the venue actually uses, even if it is stored outside the booking workbook.

Apply [the migration SQL](../db/workspace/001_migration_baselines.sql) on an isolated PostgreSQL database. The database administrator grants `stagebook_migration_import` to a dedicated non-owner login whose name starts with `stagebook_workspace_import_`, then inserts its single venue mapping into `stagebook_migration.import_scope`. Keep that login and the migration keys outside Vercel's app runtime. Use independent 32-byte keys encoded as hex.

With `STAGEBOOK_IMPORT_DATABASE_URL`, `STAGEBOOK_MIGRATION_KEY`, and `STAGEBOOK_PAYOUT_MIGRATION_KEY` supplied through protected configuration, run:

```sh
node scripts/import-workspace-baseline.mjs APPROVED_VENUE_ID /path/to/protected-source.json
```

A retry compares the existing immutable baseline to the same input. A different snapshot requires a separate rehearsal database. The importer never prints the source, database response, identifiers, or key material.

### Seed the operational workspace

After creating the archive, use the same validated snapshot with `STAGEBOOK_SEED_DATABASE_URL` and the operational encryption keys.

```sh
node scripts/seed-workspace-postgres.mjs APPROVED_VENUE_ID /path/to/protected-source.json
```

The seeder inserts the state and payout rows atomically. It compares all decrypted values to the input. It will refuse a different pre-existing workspace.

## Production cutover

1. Reconcile any unresolved source rows, archive the reporting workbook and original templates, and check that all payout references resolve. Rehearse exports for the venue's actual filing templates in staging. Reconcile counts, dates, fees, payment totals, and legacy signing links in a protected environment.
2. Rehearse retention on a disposable copy using the venue’s current retention interval. Map a separate `stagebook_workspace_retention_<scope>` login to the venue and grant `stagebook_workspace_retention`. Configure its connection in `STAGEBOOK_RETENTION_DATABASE_URL`, with a separate `STAGEBOOK_RETENTION_SECRET`. An authenticated GET to `/api/workspace-retention` returns only dry-run counts. An authenticated POST applies the plan only with `STAGEBOOK_RETENTION_ENABLED=1`. The usual app database role cannot delete payout records. Agree on protected archive and backup retention separately.
3. At the agreed cutover, pause booking writes in the app and workbook, disable the old mail and edit automations, and reconcile any uncertain mail. The workbook owner can run [the snapshot helper](../scripts/export-workspace-cutover.gs) from the current bound Apps Script project. Set its archive IDs to include the active reporting workbook and other original templates. Keep the owner-only file in an approved protected transfer location.
4. Import the final source into the isolated production database schema and compare state, payout, and archive to that snapshot. Keep the protected source and prior deployment available for recovery.
5. Switch Vercel to the prepared environment and verify the shared login, calendar, outstanding artist links, receipts, and payment reports. Start the new worker after confirming the old mail automation is disabled. A rollback after PostgreSQL accepts new writes requires reconciling those transactions before reopening the Sheet.

## Reporting workbook parity

Control → Reports → Historical reports downloads six CSVs from the migrated reporting ledger. The archive is encrypted with the payout key and scoped to the venue. Staff sign in with the normal Stagebook account. The export audit records only the report type, year, venue and time. The reporting ledger preserves the imported review and filing fields. New payments have a separate classification and eIndkomst filing workflow in Control → Tax reporting. The historical CSVs preserve the original workbook rows.

Use [the reporting migration](../db/workspace/004_reporting_archive.sql) to install the tables. With Python and openpyxl available, extract the reporting ledger from the protected snapshot. Validate the six formats before using the restricted seed login and operational encryption keys to import. A retry verifies the same data. The seed login can insert an archive and the runtime can read it. Neither can overwrite the import.

```sh
python3 scripts/prepare-workspace-reporting.py /protected/snapshot.json /protected/reporting-ledger.json
node scripts/import-workspace-reporting.mjs /protected/reporting-ledger.json --check
node scripts/import-workspace-reporting.mjs /protected/reporting-ledger.json
```

The reporting workbook covers more than the payment ledger. Preserve the honorarium ledger, its review and filing fields, and source contract and payment IDs before linking records to a database booking. Preserve dated invoice fields, tax receipt and filing state, the selected payer SE number, and municipality case references from the reporting source. The raw workbook archive also preserves its formulas and layout.

| Existing workbook view | Stagebook migration status |
| --- | --- |
| SKAT - Månedlig | CSV counterpart preserves the ten columns, actual payment month, and the reviewed, pending CPR B-income selection. Dates are ISO text in the CSV. |
| SKAT - Årsoversigt | CSV counterpart preserves reporting year and groups approved positive B-income by recipient ID and musician name, including already reported payments. |
| KK - Halvår and KK - Årsafregning | CSV counterparts preserve the eight columns and original eligibility, using the concert date, approved clips, and paid amounts linked by source contract ID. January through June is the first half used by the current workbook. |
| Honorarklip and Revisor | CSV counterparts preserve grant totals and the difference between concert and musician clips, plus the 18 accountant columns. The accountant report includes every row with a source contract, including unpaid and corrected entries. |
| eIndkomst | Existing official upload generator remains separate. It requires explicitly reviewed eligible payments and retains the actual payment date and period. |

The two SKAT CSVs are working reports. Their CSV headers and selection logic match the workbook views. The formatter intentionally rejects malformed CPRs and invalid calendar dates in the monthly view. The spreadsheet layout, formatting, and formulas remain in the archived workbook. Neither CSV is an eIndkomst upload.

The authenticated reporting workflow must supply the fields below after migration. Do not infer tax category, approval, or filing status from an amount or ID. For an isolated fixture or authorized private export, the read-only converter accepts a JSON array with these columns mapped from `Honorarer`.

| Input field | Source heading |
| --- | --- |
| contractId | Kontrakt-ID |
| musicianName | Musikernavn |
| recipientId, recipientIdType | CPR/CVR, ID-type |
| paymentCategory | Betalingstype |
| paidOn, paidAmountMinor | Udbetalingsdato, Betalt beløb (convert DKK to integer øre) |
| incomePeriodFrom, incomePeriodTo | Indkomstperiode fra, Indkomstperiode til |
| reportingSeNumber | SE-nr. til eIndkomst |
| reportingStatus, reviewStatus | Indberetningsstatus, Kontrolstatus |

Run `node scripts/export-skat-workbook.mjs monthly 2026 /protected/input.json /protected/monthly.csv` or change the view to `annual`. Keep the inputs and outputs in a restricted location. The converter creates a new file without overwriting an existing export.


### Copenhagen grant reports

Control → Reports → Copenhagen honorarium support prepares the municipality's original half-year and final-settlement Excel forms from the operational PostgreSQL workspace. Create each award-letter case for its reporting year and review the confirmed concerts to include. Stagebook pre-populates attendance, ticket figures recorded on the booking and complete honoraria linked to the performing musicians. Reviewers enter the clips actually used, reconcile actual receipts and payments, and supply any amounts the linked records don't establish. Concert reviews become stale when their source records change, including when a linked refund is recorded. In Payment history, link an earlier refund to its original payment if it was saved before refund linking was available.

The half-year file covers January through June and can include a concert supported by extraordinary funding without clips. The final file covers the year and includes concerts with used clips. Case-level fields cover the project lead, paid grant, overpayment, self-reported aggregate gender figures and the form's declarations. Leave an unknown field blank. Attach the actual concert programme and complete the applicable signatures and auditor declarations before sending the workbook. The [municipality's guidance](https://www.kk.dk/brug-byen/kultur-og-projektstoette/musik/soeg-tilskud-til-musikeres-loen-honorarstoette) lists the published deadlines and forms.

The packaged [half-year workbook](../lib/report-templates/copenhagen-half-year.xlsx) and [final-settlement workbook](../lib/report-templates/copenhagen-final-settlement.xlsx) match the municipal downloads verified 11 December 2026. Generated files retain the instructions, formulas and signature areas. Concert areas expand when needed. The final print area includes all eight columns.

The archived workbook reports remain available as historical CSVs.

The converters use the source `Kontrakter` and `Honorarer` records. The concert mapping includes contract ID (column A), performance date, band, venue, ticket price, entrance income, number of musicians, held status, and approved clips. The honorarium mapping uses contract ID and actual paid amount. The grant report follows the concert date and sums the signed paid amounts against each qualifying source contract, regardless of payment date. A missing ticket price or entrance income stays blank. Zero remains zero, so free entry can be distinguished from missing data. Per-musician amounts are rounded to the nearest øre, with ties rounded away from zero.

For a protected JSON input containing `{ concerts, honoraria }` (see `scripts/export-kk-workbook.mjs` for exactly named inputs), run `node scripts/export-kk-workbook.mjs first-half 2026 /protected/input.json /protected/kk-half.csv` or change the view to `annual`. The output is a CSV counterpart of the worksheet, with the original workbook layout kept in the archive. Duplicate qualifying source contract IDs are rejected to prevent paying the same amount into two report lines.


### Reporting rehearsal

Run `node scripts/rehearse-report-exports.mjs /path/to/new/demo-directory` to generate one fictional dataset and all 11 report files. The script checks the two SKAT reports, two Copenhagen reports, the Honorarklip summary, Revisor, honorarium review, eIndkomst Test file, and weekly, monthly and yearly payment totals. The report fixtures cover unpaid items, invoices, a tagged record, a refund, a void, a concert and payment date in different months, and a clip reconciliation difference. The eIndkomst file is a local format rehearsal with deliberately fictional identifiers.


## Hardening notes (migration 006 and related changes)

- **Apply `db/workspace/006_public_throttle.sql`** before deploying. It adds the per-venue `public_throttle` table that rate-limits the public registration and booking-link routes (fixed window, keyed by an HMAC of the client address). Booking-code verification is limited strictly: it answers 503 if the client address is unknown.
- **`STAGEBOOK_BOOKING_SIGNING_SECRET` is required** in PostgreSQL mode. Without it the app reports itself as unconfigured instead of falling back to `GOOGLE_SCRIPT_SECRET`. Old links signed with the legacy secret still open.
- **Key rotation.** Records carry a short key id (`kid`). To rotate: set the new key as `STAGEBOOK_WORKSPACE_KEY` (or `STAGEBOOK_PAYOUT_KEY`) and move the old one to `*_KEY_PREVIOUS`. Records open with either key and are re-sealed with the new key on their next write. Remove the previous key only after every venue has written once and the retention job has run. Independent workspace and payout keys are enforced.
- **Write conflicts.** Mutating routes retry up to four times with jitter when two staff members save at once (`WORKSPACE_CONFLICT`), within a 25 s budget, before showing the conflict to the user.
- **Legacy Google script.** `/Code.gs` answers 404 in PostgreSQL mode, and the Google path is refused in production unless `STAGEBOOK_ALLOW_GOOGLE=1`. The file is still shipped because tests and tooling reference it; delete it together with those references once Google mode is retired.
- **Mail.** A send whose outcome is unknown is never retried automatically (it could double-send). The staff Retry action reuses the same Resend idempotency key, so it is safe. iCloud SMTP has daily limits; prefer a verified Resend domain for volume.
- **Retention.** The retention window removes live records; Neon point-in-time history keeps older copies for its own window. Check that window against the five-year policy with the accountant.
- **Security headers.** `vercel.json` sets a CSP (self only, no framing, no `unsafe-eval`), HSTS, Permissions-Policy and COOP. Check the app in a browser after deploying; the CSP allows inline scripts and styles because Next.js needs them.
- **State size.** Each venue is one encrypted JSON envelope. Watch its size; if saves get slow, move bookings to relational tables (draft in `db/control`).
- **CI.** `.github/workflows/workspace-postgres.yml` applies migrations 001-006 on PostgreSQL 16 and runs `db/workspace/test_workspace.sql`.
