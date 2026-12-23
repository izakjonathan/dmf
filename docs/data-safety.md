# Working safely with Stagebook's data

Read this before any work on the production database: backups, restore tests, schema changes, data fixes, encryption keys or deleting old data. Stagebook holds contracts, CPR numbers and bank details, so losing or leaking them is worse than any delay. Roles and setup are in [postgres-migration.md](postgres-migration.md).

This repository is public. Report backup status and weaknesses to the owner, never in a file, commit or pull request.

## Always

- Confirm the Neon project before every write. `Baros` is a different project: never touch it.
- Never print envelopes, CPR numbers, bank details, connection strings or keys. Never ask for a key in chat.
- Never delete the `state` row, edit an envelope with SQL or turn off row-level security.
- Before a write to production, show the owner the exact SQL, the target and how to undo it, and wait for a yes to that change.
- Never delete a backup or branch the owner has not named.

## Back up

1. Look at the restore window, existing snapshots and branches.
2. Create a snapshot, or a branch named `backup-before-<reason>-<YYYY-MM-DD>`, from the production branch.
3. Confirm that it exists, with its time and source, before calling it a backup.

A backup cannot be read without `STAGEBOOK_WORKSPACE_KEY` and `STAGEBOOK_PAYOUT_KEY`. The owner must keep both outside Vercel. A copy inside Neon does not help if the Neon account is lost.

## Test a restore

1. Restore to a new branch, never over production.
2. Compare tables, row counts, `state.revision` and `updated_at` with what is expected.
3. This does not prove that the data can be decrypted. Say so, unless the owner has run the app against the restored branch.

After changing the backup, the restore statements, the codec or the schema, run `npm run test:restore` against an empty local PostgreSQL with `db/workspace/00*.sql` and `db/control/00*.sql` applied. It backs up a made-up workspace and musician directory, damages them and restores them. GitHub runs it for changes in `db/workspace`.

## Change the schema

1. Add a new numbered file in `db/workspace/` or `db/control/`, with its test. Never edit an applied file.
2. Prefer changes that only add. The live version must keep working, because the database changes before the code does. Split a rename or removal into two releases.
3. New tables need row-level security enabled and forced, a venue policy and the smallest grants.
4. Try it on a Neon branch and run the SQL tests there.
5. Back up, get the yes, run it in one transaction and check the resulting schema. Then release the code.

## Fix data

Go through the store in `lib/`, which checks the revision and writes to the audit table. Keep corrections visible as corrections. Never rewrite a signed contract or a recorded payment to hide a mistake.

## Rotate keys

Follow "Key rotation" in [postgres-migration.md](postgres-migration.md). The owner sets the values in Vercel. Keep the old key for as long as any backup needs it.

## Delete old data

Automatic deletion stays off until the owner has confirmed the period with the accountant. Then do the dry run (GET `/api/workspace-retention`), show the counts, back up and wait for a yes. Backups still contain what was deleted until they expire.
