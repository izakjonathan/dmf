# Venue workspace loading and actions

The signed-in workspace starts with one authorized, private response from
`GET /api/workspace?desk=1`. Both projections come from the same Apps Script
read. Logged-out visitors only receive the sign-in or setup state. The API
does not add a shared or persistent cache. Account reveals and full contract
copies still use their dedicated requests.

The venue tabs share a snapshot in page memory. After 30 seconds, switching
workspaces or returning focus can refresh it without blanking the screen.
Those triggers share an in-flight request. Explicit refresh bypasses the
freshness window. Writes return the new projection, so the booking queue
and history don't need to fetch what the write has just saved. Older and
previous-session responses must not replace it; sign-out clears it.
Apps Script, payment eligibility, and signature requirements are unchanged.

Use one filled green action for the next step in a task (for example
New booking or Record selected payments). Use an outline for an alternate
action, quiet text for utilities, and pink text or outline for destructive
actions. Filters, tabs and record rows keep their own visual language.
Keep a visible label when an icon's meaning isn't obvious, give icon controls
an accessible name and keep workspace actions at least 44 px tall.
