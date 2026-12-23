# Stagebook release check (old Google Sheets build)

This compares copies of the Apps Script from the Google Sheets build. It is not part of a normal release: use [release.md](release.md).

Stagebook has three independently changing copies of its Apps Script:

| Copy | Where to identify it |
| --- | --- |
| Repository | The checkout's public/Code.gs, or public/Code.gs at a specified local Git ref. |
| Saved Apps Script HEAD | The current saved Code.gs in the workbook's Apps Script editor. An installed spreadsheet trigger configured for Head uses this code. |
| Published web app | The immutable version number listed under Deploy → Manage deployments for Stagebook's active web app, and that version's Code.gs in Project history. |

A mismatch is not always an outage. For example, a workbook can run a newer saved payment-date handler while the web app remains deliberately pinned to an earlier version. Treat any difference as a reason to compare the changes before replacing code, not as permission to redeploy. Confirm the spreadsheet trigger's deployment in **Triggers** if the release affects spreadsheet edits.

## Check the repository before opening a PR

Run:

    npm ci
    npm run check:release

This runs the existing generated-workflow comparison in read-only mode. It catches changes to workflow TypeScript that were not synced into public/Code.gs. If generated code is stale, run the following in a **development checkout**, review the diff, and rerun the check:

    npm run sync:booking-workflow
    npm run check:release

## Compare the three copies before a release

1. Fetch the intended repository ref separately, then use that ref or its commit SHA below. If you omit the flag, the comparison uses the working copy, not remote GitHub.
2. In the bound Apps Script editor, copy the **entire saved Code.gs** to a private local UTF-8 file outside the repository. Do not copy project properties, credentials, spreadsheet data, or other tabs. Do not change or save the source in Google.
3. In **Deploy → Manage deployments**, note the active version for the web app Stagebook uses. Close the dialog without changing it. In **Project history**, select that exact numbered version and copy its entire Code.gs to a second private local UTF-8 file. Do not substitute **Current version** for this snapshot.
4. Run this command, substituting your actual paths, ref, and version number:

       npm run check:release -- --git-ref=origin/main --head-file=/tmp/stagebook-head.gs --deployed-file=/tmp/stagebook-deployed.gs --deployed-version=25

The report shows three SHA-256 fingerprints and a comparison for each pair. The comparison normalizes CRLF and final newlines, but otherwise checks exact source text. The generated-workflow check always examines the current checkout; check out the candidate release if you want its generated code verified. Exit code 0 means the checks requested passed; 1 means they found a difference or failed parity; 2 means the input could not be verified.

The version number is operator-supplied. The command does **not** authenticate a snapshot, locate a deployment URL, inspect Google trigger settings, compare project properties, or validate the running Vercel release. It never contacts GitHub, Google, or Vercel, writes to the files, or prints their contents. Independently confirm the correct Apps Script project and deployment before interpreting a match. Keep the two local snapshots out of commits, then remove them when you no longer need them.
