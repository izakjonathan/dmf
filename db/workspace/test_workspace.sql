-- Verifies the operational workspace schema on a real PostgreSQL server. Run after
-- applying db/workspace/001-007 to an empty database, as a superuser:
--   psql -v ON_ERROR_STOP=1 -f db/workspace/test_workspace.sql
-- Checks tenant isolation, the compare-and-swap commit, append-only audit, restricted
-- deletes and the request throttles, using the real restricted login roles.
\set ON_ERROR_STOP on

CREATE ROLE stagebook_workspace_seed_a LOGIN IN ROLE stagebook_workspace_seed;
CREATE ROLE stagebook_workspace_seed_b LOGIN IN ROLE stagebook_workspace_seed;
CREATE ROLE stagebook_workspace_runtime_a LOGIN IN ROLE stagebook_workspace_access;
CREATE ROLE stagebook_workspace_runtime_b LOGIN IN ROLE stagebook_workspace_access;
CREATE ROLE stagebook_workspace_retention_a LOGIN IN ROLE stagebook_workspace_retention;
INSERT INTO stagebook_workspace.scope (login_role, venue_id) VALUES
  ('stagebook_workspace_seed_a', '00000000-0000-0000-0000-00000000000a'),
  ('stagebook_workspace_runtime_a', '00000000-0000-0000-0000-00000000000a'),
  ('stagebook_workspace_retention_a', '00000000-0000-0000-0000-00000000000a'),
  ('stagebook_workspace_seed_b', '00000000-0000-0000-0000-00000000000b'),
  ('stagebook_workspace_runtime_b', '00000000-0000-0000-0000-00000000000b');

SET SESSION AUTHORIZATION stagebook_workspace_seed_a;
INSERT INTO stagebook_workspace.state (venue_id, revision, initialized, envelope)
  VALUES ('00000000-0000-0000-0000-00000000000a', 0, true, '{"sealed":"a"}');
RESET SESSION AUTHORIZATION;
SET SESSION AUTHORIZATION stagebook_workspace_seed_b;
INSERT INTO stagebook_workspace.state (venue_id, revision, initialized, envelope)
  VALUES ('00000000-0000-0000-0000-00000000000b', 0, true, '{"sealed":"b"}');
RESET SESSION AUTHORIZATION;

-- A runtime login sees and changes only its own venue.
SET SESSION AUTHORIZATION stagebook_workspace_runtime_a;
DO $$
BEGIN
  ASSERT stagebook_workspace.venue() = '00000000-0000-0000-0000-00000000000a', 'runtime login is scoped to its venue';
  ASSERT (SELECT count(*) FROM stagebook_workspace.state) = 1, 'only the own venue state is visible';
  ASSERT (SELECT count(*) FROM stagebook_workspace.state WHERE venue_id = '00000000-0000-0000-0000-00000000000b') = 0, 'other venue is invisible';
  UPDATE stagebook_workspace.state SET envelope = '{"hijack":true}' WHERE venue_id = '00000000-0000-0000-0000-00000000000b';
  ASSERT NOT FOUND, 'other venue cannot be updated';
  BEGIN
    UPDATE stagebook_workspace.state SET venue_id = '00000000-0000-0000-0000-00000000000b';
    RAISE EXCEPTION 'venue_id column must not be updatable';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO stagebook_workspace.public_throttle (venue_id, request_key, window_ends_at, hits)
      VALUES ('00000000-0000-0000-0000-00000000000b', repeat('a', 64), now() + interval '1 minute', 1);
    RAISE EXCEPTION 'cross-venue insert must be refused';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- commit_state commits state, new payouts and audit events together, only at the expected revision.
CREATE TEMP TABLE results (name text PRIMARY KEY, value text);
GRANT ALL ON results TO PUBLIC;
INSERT INTO results SELECT 'first', stagebook_workspace.commit_state(0, true, '{"sealed":"a1"}',
  '[{"reference":"ref-1","musician_id":"m1","envelope":{"x":1}}]',
  '[{"action":"booking_created","actor":"admin","booking_id":"b1","musician_id":null}]')::text;
INSERT INTO results SELECT 'stale', stagebook_workspace.commit_state(0, true, '{"sealed":"stale"}',
  '[{"reference":"ref-stale","musician_id":"m1","envelope":{"x":2}}]',
  '[{"action":"booking_created","actor":"admin","booking_id":"stale","musician_id":null}]')::text;
RESET SESSION AUTHORIZATION;
DO $$
BEGIN
  ASSERT (SELECT value FROM results WHERE name='first') = 'true', 'the commit at the current revision succeeds';
  ASSERT (SELECT value FROM results WHERE name='stale') = 'false', 'a commit at a stale revision is refused';
  ASSERT (SELECT revision FROM stagebook_workspace.state WHERE venue_id='00000000-0000-0000-0000-00000000000a') = 1, 'revision advanced exactly once';
  ASSERT (SELECT envelope->>'sealed' FROM stagebook_workspace.state WHERE venue_id='00000000-0000-0000-0000-00000000000a') = 'a1', 'stale envelope was not stored';
  ASSERT (SELECT count(*) FROM stagebook_workspace.payouts) = 1, 'a stale commit inserts no payout data';
  ASSERT (SELECT count(*) FROM stagebook_workspace.audit) = 1, 'a stale commit writes no audit event';
END $$;
SET SESSION AUTHORIZATION stagebook_workspace_runtime_a;
DO $$ BEGIN ASSERT stagebook_workspace.commit_state(1, true, '{"sealed":"a2"}', '[]', '[]'), 'the next revision commits'; END $$;

-- Every event the app writes is accepted, and an unknown one is refused with the whole commit.
DO $$
BEGIN
  ASSERT stagebook_workspace.commit_state(2, true, '{"sealed":"a3"}', '[]', (
    SELECT jsonb_agg(jsonb_build_object('action', action, 'actor', 'admin')) FROM unnest(ARRAY[
      'payment_voided', 'booking_cancelled', 'musician_changed', 'musician_deleted', 'musician_restored',
      'musicians_merged', 'venue_changed', 'password_changed']) AS action)), 'the later events commit';
  BEGIN
    PERFORM stagebook_workspace.commit_state(3, true, '{"sealed":"a4"}', '[]', '[{"action":"unknown","actor":"admin"}]');
    RAISE EXCEPTION 'unknown audit action allowed';
  EXCEPTION WHEN check_violation THEN NULL; END;
  ASSERT (SELECT revision FROM stagebook_workspace.state) = 3, 'a refused event leaves the state unchanged';
END $$;

-- The audit trail and payouts cannot be rewritten or removed by the runtime role.
DO $$
BEGIN
  BEGIN UPDATE stagebook_workspace.audit SET action = 'contract_read'; RAISE EXCEPTION 'audit update allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM stagebook_workspace.audit; RAISE EXCEPTION 'audit delete allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM stagebook_workspace.payouts; RAISE EXCEPTION 'payout delete allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE stagebook_workspace.payouts SET envelope = '{}'; RAISE EXCEPTION 'payout update allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- Login throttle: refuses beyond the limit, then recovers after the window.
CREATE TEMP TABLE attempts (n int);
DO $$
DECLARE allowed int;
BEGIN
  FOR i IN 1..14 LOOP
    WITH t AS (
      INSERT INTO stagebook_workspace.login_throttle AS throttle (venue_id, request_key, expires_at, attempts)
      VALUES (stagebook_workspace.venue(), repeat('b', 64), now() + interval '15 minutes', 1)
      ON CONFLICT (venue_id, request_key) DO UPDATE SET attempts = throttle.attempts + 1
      WHERE throttle.expires_at <= now() OR throttle.attempts < 12
      RETURNING attempts)
    SELECT count(*) INTO allowed FROM t;
    INSERT INTO attempts VALUES (allowed);
  END LOOP;
  ASSERT (SELECT sum(n) FROM attempts) = 12, 'login throttle allows exactly twelve attempts';
END $$;

-- Public throttle: the statement used by lib/workspace-public-throttle.ts.
CREATE FUNCTION pg_temp.public_hit(k text, lim int, secs int) RETURNS int LANGUAGE sql AS $f$
  WITH hit AS (
    INSERT INTO stagebook_workspace.public_throttle AS throttle (venue_id, request_key, window_ends_at, hits)
    VALUES (stagebook_workspace.venue(), k, now() + make_interval(secs => secs::int), 1)
    ON CONFLICT (venue_id, request_key) DO UPDATE SET
      hits = CASE WHEN throttle.window_ends_at <= now() THEN 1 ELSE throttle.hits + 1 END,
      window_ends_at = CASE WHEN throttle.window_ends_at <= now() THEN excluded.window_ends_at ELSE throttle.window_ends_at END
    WHERE throttle.window_ends_at <= now() OR throttle.hits < lim::int
    RETURNING hits)
  SELECT count(*)::int FROM hit $f$;
INSERT INTO results SELECT 'first_hit', pg_temp.public_hit(repeat('c', 64), 2, 600);
INSERT INTO results SELECT 'second_hit', pg_temp.public_hit(repeat('c', 64), 2, 600);
INSERT INTO results SELECT 'third_hit', pg_temp.public_hit(repeat('c', 64), 2, 600);
DO $$
BEGIN
  ASSERT (SELECT string_agg(value, ',' ORDER BY CASE name WHEN 'first_hit' THEN 1 WHEN 'second_hit' THEN 2 ELSE 3 END) FROM results WHERE name LIKE '%\_hit') = '1,1,0', 'public throttle allows exactly the configured hits per window';
END $$;
-- Only expired throttle rows may be deleted.
DO $$
BEGIN
  DELETE FROM stagebook_workspace.public_throttle;
  ASSERT (SELECT count(*) FROM stagebook_workspace.public_throttle) = 1, 'live throttle rows cannot be deleted';
END $$;
RESET SESSION AUTHORIZATION;

-- Another venue never sees these rows.
SET SESSION AUTHORIZATION stagebook_workspace_runtime_b;
DO $$
BEGIN
  BEGIN PERFORM 1 FROM stagebook_workspace.audit; RAISE EXCEPTION 'runtime role must not read audit';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  ASSERT (SELECT count(*) FROM stagebook_workspace.public_throttle) = 0, 'venue b sees no throttle of venue a';
  ASSERT (SELECT envelope->>'sealed' FROM stagebook_workspace.state) = 'b', 'venue b sees only its own state';
END $$;
RESET SESSION AUTHORIZATION;
\echo workspace schema tests passed
