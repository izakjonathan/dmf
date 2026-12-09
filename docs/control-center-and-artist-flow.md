# Stagebook control center and artist flow

## References and decisions

- [Livelog documentation / product images](https://www.livelog.dk/funktioner/): the LiveLinks view puts the show title, stage and times on a read-only summary, then groups what the recipient can provide. Submitted band and crew, riders and documents are attached to the show. The dashboard exposes recent changes and uploaded files. Borrow the separation of agreed information and outstanding inputs, not the table-heavy visual layout or a single shared payment form.
- [Show-day example](https://www.livelog.dk/saadan-fungerer-livelog/#fase-3): chronological time rail, with soundcheck and on/off-stage states distinct. Stagebook keeps date cards and follows the same source schedule; no invented times or access to private data.
- [Livelog fees and musician profiles](https://www.livelog.dk/nyheder/musikere-modul/): display allocated fees beside the agreed total. Stagebook must not confuse allocation, payment eligibility, funds recorded as paid, or a government filing.
- [Livelog FAQ](https://www.livelog.dk/faq/): LiveLinks field sets can be templated and day sheets exported. Public material does not prove its individual payout-identity verification flow. Stagebook should preserve the existing distinct automatic band and musician links, verified returning profiles and private payee data. Future opportunity: press kit with photo credit and permission, reusable venue defaults and a website draft approved by the owner.

## Removing the spreadsheet safely

1. **Operator surface:** enter and review day-to-day work in Stagebook. The Overview dashboard shows upcoming work, unresolved actions, payment totals and reporting destinations. Reports downloads the current filtered period totals as an accounting CSV. Tax reporting separately offers payment-detail review CSV and the limited eIndkomst upload file. None is a filing or a substitute for the municipality's required template. Keep the current Sheets adapter and data intact.
2. **Data model in a staging environment:** prototype a relational store for venues, bookings, lineup/attendance versions, contracts/signature versions, payments and an idempotent email outbox. Separate private payout/CPR fields behind explicit access checks; never place them in dashboard projections or operational logs. Design named owner/staff roles and tenant guardrails before adding a second venue.
3. **Prove parity:** rehearse on synthetic data and then an authorized restricted copy. Reconcile source IDs, per-month actual paid amounts, and pending or uncertain mail. Preserve signed PDFs and original timestamps; replay neither old sends nor payment recording. Check that existing links resolve under their existing expiry and ownership rules. Test export/restore and a rollback drill.
4. **Cutover:** pick a write-free window and approved rollback point. Take a final reconciled snapshot, switch the single writer, and keep the old workbook read-only during a defined rollback window. No indefinite dual writes. Keep the separate Blågårds municipal reporting workbook out of scope until the official reporting outputs and reconciliation are proven.

This release does not provision infrastructure, migrate records, change Apps Script, publish shows to a public venue site, or add staff access.
