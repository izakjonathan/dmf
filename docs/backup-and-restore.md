# Backup and restore

- Every morning the scheduled job saves a copy to the project's private Vercel Blob store as `backups/stagebook-YYYY-MM-DD.json`. Copies are kept for 35 days. The copy is opened with the keys and read back before it counts. If it fails, the venue's mail sender gets an email.
- "Password and backup" in Stagebook shows when the last copy was saved.
- Neon also keeps a few hours of history on the free plan. Use that first for a mistake made just now.
- **A copy can only be opened with `STAGEBOOK_WORKSPACE_KEY` and `STAGEBOOK_PAYOUT_KEY`.** Vercel does not show them again. Keep both in a password manager, together with any `_PREVIOUS` keys.

## Put a copy back
1. Take a Neon backup branch of the current database.
2. Download the copy from Vercel: Storage, the Blob store, `backups`.
3. Check it: `node --experimental-strip-types scripts/check-backup.mjs <file>` with the two keys set in the shell.
4. Print the statements with `--sql`, run them on a Neon test branch, and open Stagebook against that branch.
5. Run the same statements on the main branch as the database owner. Everything saved after the copy was taken is lost, so check what that is first.
