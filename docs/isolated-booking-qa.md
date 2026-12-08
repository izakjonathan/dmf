# Isolated Stagebook booking-to-payment verification

Run the automated scenario from a clean checkout after `npm ci`:

```sh
node --experimental-strip-types --test tests/booking-routes.test.ts
```

This does not use credentials or network access. The harness runs the real
Next.js route handlers and selected Apps Script functions with a synthetic
Bookings tab, in-memory state, a fake email outbox, and the repository's blank
DMF PDF. Test recipients use the reserved `example.test` domain. No money or
mail leaves the process.

The scenario verifies:

- **Booking and invitation:** saving a new booking creates one sheet row and one
  queued invitation, even if the request is repeated. The fake mailer sends
  only after the row has settled. The private act link and the shared musician
  link are taken from the captured invitation and used by the respective routes.
- **Registration and agreements:** two musicians register, the last registration
  triggers two signing requests, and the fake mailer attaches the checksum-verified
  blank DMF PDF. Both musicians sign, but neither gets a final receipt yet.
- **Attendance and receipts:** Sheet attendance is exercised on a disposable
  snapshot. In the main scenario an owner records one played and one absent.
  Only the musician who played is reviewed for venue countersignature; only that
  musician receives the final receipt and can open the captured receipt link.
- **Payment:** the sheet shows `Ready to pay` and points to the exact booking.
  The payment queue excludes the absent musician. Recording the payment adds
  one payment record and a repeated request is rejected. The absent case remains
  open until the venue resolves it. Once resolved, workflow status shows
  `Complete`, while the sheet's technical `Payment complete` checkbox remains
  false because not all booked musicians have actual payment records.

The harness exercises the Sheet payment review/record route, not a real Google
edit trigger. Use the existing `tests/sheet-payment-date.test.ts` separately to
verify the AZ edit handler with mock Apps Script services. The automated test
does not verify Google authorization, actual mail delivery, or iPhone Safari.

## Optional real staging checklist

For interactive testing without a workbook or sign-in, run the in-memory test workspace described in the README. To exercise real Google Sheets triggers and email, use a separate authenticated staging deployment and a new blank, restricted workbook. Use synthetic records, new staging-only credentials, and test recipients you control. Keep the live workbook and its triggers separate.

Set `STAGEBOOK_APP_ORIGIN` to the same staging HTTPS origin in the app environment and in the bound Apps Script project properties. The origin controls links, the blank PDF fetch and the Sheet approval callback. Leave it unset only for the existing production deployment. In the staging script, set `STAGEBOOK_TEST_RECIPIENTS` to a comma-separated list of approved test addresses. A non-production origin blocks delivery to other recipients and blocks queued messages that contain the current production origin. Use a staging URL reachable by Google Apps Script, and verify the link and callback destinations before enabling triggers. The in-memory test workspace has no Google integration.

1. In the staging app, create a booking dated today with two musicians. Also
   try starting one from the seven required Sheet inputs. Confirm the form
   links reach only staging. Confirm exactly one invitation reaches the test
   inbox for each booking.
2. Open the private contact link and shared registration link on iPhone Safari.
   Complete the schedule and register both aliases. Test both signing emails and
   the blank PDF attachment; sign with both aliases.
3. On iPhone, open the signed-in Calendar. In the act’s
   performance checklist mark one musician played, one absent. Countersign only
   the played musician's agreement and verify access to that receipt. The absent
   alias should not receive a countersigned receipt.
4. Open the Sheet's **Next action** link from iPhone and confirm it returns to
   the exact staging booking. Record a synthetic payment for the played
   musician only, then try it again and verify no duplicate payment. Resolve the
   absent exception and confirm the workflow and checkbox behave as above. Use
   a separate all-ready booking to check column AZ accepts `dd.mm.yyyy` and
   rejects a future date.
5. Turn off the staging script's triggers and keep the staging artifacts
   restricted or delete them when the test run is no longer needed. Record
   results without exposing links, tokens, or payout details.
