> The separate Neon Auth login described below was removed on 23 December 2026. The directory uses the shared admin login and `CONTROL_WORKBOOK_DIRECTORY_*`.

# Control runtime provisioning

Sandbox only. Confirm the Neon project is stagebook-control-dev before proceeding.

1. Apply 003_runtime_role.sql using the migration owner.
2. Provision a strong unique password for stagebook_control_runtime using the database administration interface, and enable LOGIN. Do not commit the password or send it in chat.
3. Configure CONTROL_DATABASE_URL in Vercel for Preview, restricted to stagebook-control-m1, using the restricted login and TLS. Do not replace DATABASE_URL.
4. Verify the login has no administrative memberships, cannot bypass RLS, and can assume only control_directory for application operations.
5. Before enabling any directory endpoint, integrate verified Neon Auth sessions and map their immutable subject to a venue membership. Never trust a browser-supplied actor or venue as authorization.
6. Each directory transaction must assume control_directory locally and set actor and venue with parameterized set_config calls. Roll back on failure. Never expose a general SQL endpoint.
7. Test missing identity, cross-venue access, finance read-only access and staff denial using the actual restricted login.

No production data, real musician information or production credentials are permitted. The owner connection is for controlled migrations and the existing fixed diagnostic only. Do not fall back to it for runtime operations.

## Authenticated directory

1. Apply `004_authenticated_directory.sql` in the same isolated Neon development database using the migration role. The runtime user cannot apply schemas or grant memberships.
2. Enable Neon Auth for that development branch. Set `NEON_AUTH_BASE_URL` to its Auth URL and `NEON_AUTH_COOKIE_SECRET` to a separate random secret of at least 32 characters. Scope both to Vercel Preview for `stagebook-control-m1` alongside the existing restricted `CONTROL_DATABASE_URL`. Add the development preview origin to Neon Auth's trusted domains if required. Redeploy after changing variables.
3. Provision fictional email/password accounts through Neon Auth and add a fictional venue. Insert a membership using each account's immutable Neon Auth user ID in `stagebook_control.memberships.user_id`. Email addresses are not membership identifiers. Use roles `admin`, `booker`, and `finance`; legacy `staff` memberships have no Control access.
4. Check sign-in/sign-out, create a fictional band and musician as a booker, link them, reload, and confirm the same records from a second session. Verify finance can read without changing directory records and an account in another venue cannot read or write them. Use a second fictional venue and user for the isolation check.

Administrators and bookers can edit directory data. Finance has read-only directory access. In the browser-local simulation, administrators and bookers prepare bookings and agreements, and administrators and finance can record demo payments. The existing browser-only directory is retired. Demo bookings and fee splits remain local and are scoped by signed-in account and venue.

For passwordless sign-in, enable **Magic Link** on the development Neon branch and leave **Allow New User Registration** off. Add the Control branch URL to the Neon trusted domains. Open the Control preview through that same URL, request the link, then open the emailed link in the same browser so the SDK can finish the session exchange.

## Production release

Provision a separate Neon target for the Control directory. Apply the reviewed Control schema and runtime-role migrations as the migration role, enable Auth and Magic Link there, and provision the intended user and venue memberships. Use `stagebook_control_runtime` for application traffic. The preview-only diagnostics remain disabled on Production.

Set these variables for **Production** on the Stagebook Vercel project before deploying:

| Variable | Value |
| --- | --- |
| `CONTROL_PUBLIC_ORIGIN` | Exact public HTTPS origin, without `/control` or a trailing slash |
| `CONTROL_DATABASE_URL` | TLS connection URL for the restricted production Control role |
| `CONTROL_AUTH_BASE_URL` | Auth URL for the production Control Neon branch |
| `CONTROL_AUTH_COOKIE_SECRET` | New random secret of at least 32 characters |

Add the same public origin under the production Neon Auth trusted domains. Use a fictional record to verify the first authenticated save. The directory uses PostgreSQL. Booking and payment simulations remain in the browser.
