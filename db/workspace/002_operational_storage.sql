BEGIN;
CREATE SCHEMA stagebook_workspace;
REVOKE ALL ON SCHEMA stagebook_workspace FROM PUBLIC;

CREATE ROLE stagebook_workspace_access NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE stagebook_workspace_seed NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA stagebook_workspace TO stagebook_workspace_access, stagebook_workspace_seed;

CREATE TABLE stagebook_workspace.scope (
  login_role name PRIMARY KEY,
  venue_id uuid NOT NULL
);
CREATE FUNCTION stagebook_workspace.venue() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT venue_id FROM stagebook_workspace.scope WHERE login_role = session_user::name
$$;
REVOKE ALL ON FUNCTION stagebook_workspace.venue() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stagebook_workspace.venue() TO stagebook_workspace_access, stagebook_workspace_seed;

CREATE TABLE stagebook_workspace.state (
  venue_id uuid PRIMARY KEY,
  revision bigint NOT NULL CHECK (revision BETWEEN 0 AND 9007199254740991),
  initialized boolean NOT NULL,
  envelope jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE stagebook_workspace.payouts (
  venue_id uuid NOT NULL REFERENCES stagebook_workspace.state(venue_id),
  reference text NOT NULL,
  musician_id text NOT NULL,
  envelope jsonb NOT NULL,
  PRIMARY KEY (venue_id, reference)
);

CREATE TABLE stagebook_workspace.audit (
  venue_id uuid NOT NULL REFERENCES stagebook_workspace.state(venue_id),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  action text NOT NULL CHECK (action IN ('contract_read', 'payout_reveal', 'booking_created', 'contact_submitted',
    'venue_signed', 'attendance_recorded', 'musician_submitted', 'contract_issued', 'musician_signed', 'payment_recorded')),
  actor text NOT NULL CHECK (actor IN ('admin', 'receipt', 'contact', 'musician')),
  booking_id text,
  musician_id text
);

DO $$
DECLARE relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY['state', 'payouts', 'audit'] LOOP
    EXECUTE format('ALTER TABLE stagebook_workspace.%I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('ALTER TABLE stagebook_workspace.%I FORCE ROW LEVEL SECURITY', relation);
    EXECUTE format('CREATE POLICY venue_scope ON stagebook_workspace.%I TO stagebook_workspace_access, stagebook_workspace_seed USING (venue_id = stagebook_workspace.venue()) WITH CHECK (venue_id = stagebook_workspace.venue())', relation);
  END LOOP;
END $$;

GRANT SELECT ON stagebook_workspace.state, stagebook_workspace.payouts TO stagebook_workspace_access, stagebook_workspace_seed;
GRANT UPDATE (revision, initialized, envelope, updated_at) ON stagebook_workspace.state TO stagebook_workspace_access;
GRANT INSERT ON stagebook_workspace.state TO stagebook_workspace_seed;
GRANT INSERT ON stagebook_workspace.payouts TO stagebook_workspace_access, stagebook_workspace_seed;
GRANT INSERT ON stagebook_workspace.audit TO stagebook_workspace_access;

-- The state and any newly issued payout references commit in the same statement.
-- A stale revision inserts no payout data.
CREATE FUNCTION stagebook_workspace.commit_state(
  expected bigint, is_initialized boolean, sealed jsonb, new_payouts jsonb, events jsonb
) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY INVOKER
SET search_path = pg_catalog
AS $$
  WITH saved AS (
    UPDATE stagebook_workspace.state
    SET revision = expected + 1, initialized = is_initialized, envelope = sealed, updated_at = now()
    WHERE venue_id = stagebook_workspace.venue() AND revision = expected
    RETURNING venue_id
  ), payout_write AS (
    INSERT INTO stagebook_workspace.payouts (venue_id, reference, musician_id, envelope)
    SELECT saved.venue_id, item.reference, item.musician_id, item.envelope
    FROM saved CROSS JOIN jsonb_to_recordset(new_payouts)
      AS item(reference text, musician_id text, envelope jsonb)
    ON CONFLICT (venue_id, reference) DO NOTHING
  ), audit_write AS (
    INSERT INTO stagebook_workspace.audit (venue_id, action, actor, booking_id, musician_id)
    SELECT saved.venue_id, event.action, event.actor, event.booking_id, event.musician_id
    FROM saved CROSS JOIN jsonb_to_recordset(events)
      AS event(action text, actor text, booking_id text, musician_id text)
  )
  SELECT EXISTS (SELECT 1 FROM saved)
$$;
REVOKE ALL ON FUNCTION stagebook_workspace.commit_state(bigint, boolean, jsonb, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stagebook_workspace.commit_state(bigint, boolean, jsonb, jsonb, jsonb) TO stagebook_workspace_access;
COMMIT;
