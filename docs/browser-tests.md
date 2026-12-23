# Browser tests

The tests in `e2e/` use Stagebook in a real browser, on sample data in memory. They never touch the live site, the database or real email.

| File | What it checks |
| --- | --- |
| `e2e/booking.spec.ts` | One booking from request to payment, with two musicians of whom one does not play. An unconfirmed booking emails nobody. Attendance stays closed until the show starts. New booking explains a missing answer, an unclear fee and a past date. |
| `e2e/pages.spec.ts` | Every main page opens in light and dark, without errors and without anything sticking out sideways. A broken link says what to do. |
| `e2e/dashboard.spec.ts` | The dashboard follows what is chosen, a phone never asks for bar sales, every guide runs to the end, and the sign-in page fits. |
| `e2e/stagebook.ts` | Shared helpers. |

Each test runs at computer size in Chromium and at iPhone size in WebKit, the engine behind Safari.

## On GitHub

They run in the `browser` job of "Stagebook checks", on every pull request and every push to production. A push to production deploys at once, so a failure there is a warning, not a stop. For changes to screens or the booking flow, open a pull request and wait for the check before merging.

## On a computer

```sh
npm run build                      # the tests use the built app, so build after every change
npx playwright install chromium webkit
npm run test:browser
npm run test:browser -- -g "request to payment"
```

Where the browsers cannot be downloaded, use an installed Chrome: `PLAYWRIGHT_CHROME_PATH=/usr/bin/google-chrome npm run test:browser`. That tests the phone size but not Safari.

## When a test fails

Read the failing step, then look at the screenshot and `error-context.md` in `test-results/`. Decide first whether the app or the test is wrong. If the app changed on purpose, update the test in the same commit. Never remove a check or add a wait just to make it pass.

## When you change Stagebook

- A new page goes in the list in `e2e/pages.spec.ts`.
- A new step in the booking flow goes in `e2e/booking.spec.ts`.
- Find things by their visible label or role, as a person would, not by CSS class.

Not covered: signing in, the real database, real email, a real iPhone and how a page looks.
