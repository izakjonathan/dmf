-- Per-client request limits for the public booking and signing routes. A fixed window
-- per (venue, key); the key is an HMAC of the route scope and client address.
BEGIN;

CREATE TABLE stagebook_workspace.public_throttle (
  venue_id uuid NOT NULL REFERENCES stagebook_workspace.state(venue_id),
  request_key text NOT NULL CHECK (request_key ~ '^[0-9a-f]{64}$'),
  window_ends_at timestamptz NOT NULL,
  hits integer NOT NULL CHECK (hits BETWEEN 1 AND 100000),
  PRIMARY KEY (venue_id, request_key)
);
CREATE INDEX public_throttle_expiration ON stagebook_workspace.public_throttle (venue_id, window_ends_at);
ALTER TABLE stagebook_workspace.public_throttle ENABLE ROW LEVEL SECURITY;
ALTER TABLE stagebook_workspace.public_throttle FORCE ROW LEVEL SECURITY;

CREATE POLICY venue_scope ON stagebook_workspace.public_throttle TO stagebook_workspace_access
  USING (venue_id = stagebook_workspace.venue()) WITH CHECK (venue_id = stagebook_workspace.venue());
CREATE POLICY expired_only ON stagebook_workspace.public_throttle AS RESTRICTIVE FOR DELETE TO stagebook_workspace_access
  USING (window_ends_at <= now());

GRANT SELECT, INSERT, UPDATE, DELETE ON stagebook_workspace.public_throttle TO stagebook_workspace_access;

COMMIT;
