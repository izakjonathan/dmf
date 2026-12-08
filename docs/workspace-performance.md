# Venue workspace loading and actions

The signed-in workspace starts with one authorized, private response from
`GET /api/workspace?desk=1`. Both projections come from the same Apps Script
read. Logged-out visitors only receive the sign-in or setup state. The API
does not add a shared or persistent cache. Account reveals and full contract
copies still use their dedicated requests.

The venue tabs share a snapshot in page memory. After 30 seconds, switching
workspaces or returning focus can refresh it without blanking the screen.
Those triggers share an in-flight request. When the saved revision and
Copenhagen date are unchanged, Apps Script reads only the revision cell and
the app keeps the existing projection. Explicit refresh requests a complete
snapshot. Writes return the new projection, so the booking queue
and history don't need to fetch what the write has just saved. Older and
previous-session responses must not replace it; sign-out clears it.

The Apps Script adapter reads the committed workspace snapshot in a single
Sheets API request without taking the workbook writer lock. The admin contract
request retrieves the contract and records its audit entry in one adapter call.
Booking creation and web ticket entry import and refresh the affected booking
row. The scheduled job, workbook edit trigger, and explicit sync still scan
the entire Bookings tab. Signing and payment source checks scan the ID column
for duplicates and read the matching row to verify the terms.

Release the app and update the existing Apps Script web app version to enable
the optimizations. Use the [release check](release-check.md) to compare saved
and deployed Apps Script first. Measure elapsed time for initial workspace
load, unchanged workspace refresh, booking creation, contract open and ticket
entry before and after the release. Use an isolated workbook for writes and
record timings without request URLs, workbook contents or contract data.

Use one filled green action for the next step in a task (for example
New booking or Record selected payments). Use an outline for an alternate
action, quiet text for utilities, and pink text or outline for destructive
actions. Filters, tabs and record rows keep their own visual language.
Keep a visible label when an icon's meaning isn't obvious, give icon controls
an accessible name and keep workspace actions at least 44 px tall.
