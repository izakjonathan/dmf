# Releasing Stagebook

Get a tested change live without overwriting other work, and prove that it works. This repository is public: never write IDs, keys, backup details or known weaknesses in it.

## When to push

- Push to `stagebook-control-production` only after the owner has said yes to this change. A yes to an earlier release does not carry over.
- Visual changes: show before and after pictures at 1440, 768 and 390 px first (see [walkthrough.md](walkthrough.md)).
- Risky work: push a feature branch and share its Vercel preview. Previews show sample data only when `STAGEBOOK_DEMO=1` is set for that branch, and the owner may need to be logged in to Vercel to open them.
- New environment variables and database changes come before the code that needs them (see [data-safety.md](data-safety.md)).

## Release

1. Check for other work. The owner and other AI tools also push here.

   ```sh
   git status --short
   git fetch origin stagebook-control-production
   git log --oneline HEAD..origin/stagebook-control-production
   ```

   If the last command lists commits, rebase onto them and test again. Never force-push.
2. Run `npm run verify` on the exact code being released. It must pass. After a change to screens or the booking flow, run `npm run test:browser` too, or wait for the browser check on the pull request.
3. Read the diff. No secrets, sample data or temporary files.
4. Note the current production commit, so there is something to go back to.
5. Push with `git push origin HEAD:stagebook-control-production`. If this commit was already built as a preview, Vercel does not build it again for production: add an empty commit first with `git commit --allow-empty -m "Release <what changed>"`.

## Check the live site

Wait about two minutes, then check:

- The newest production deployment in Vercel is ready, and its commit is the one just pushed.
- `/api/session` answers with `"connected": true`.
- `/` shows "Sign in to Stagebook" and `/control` shows "Sign in to Stagebook Control". Wait for the text; an early screenshot only shows loading.
- Something that changed is visible, if it can be seen without signing in.
- Vercel shows no new runtime errors.

If the build failed, the old version is still live. Read the build log, fix the cause and release again.

## If it is broken

Tell the owner at once what is affected. Normally, `git revert` the release, test and push. If the site is down, a Vercel rollback is faster; afterwards check that new pushes go live again, because a rollback can pause that. Neither undoes a database change.

## Report

Say that it is live, what was checked on the live site and what was not. Real bookings and real emails need the owner's login and inbox, so give one or two exact things to try. Never say something works live if it was only tested locally.
