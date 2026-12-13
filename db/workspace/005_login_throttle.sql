BEGIN;

CREATE TABLE stagebook_workspace.login_throttle (
  venue_id uuid NOT NULL REFERENCES stagebook_workspace.state(venue_id),
  request_key text NOT NULL CHECK (request_key ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 12),
  PRIMARY KEY (venue_id, request_key)
);
CREATE INDEX login_throttle_expiration ON stagebook_workspace.login_throttle (venue_id, expires_at);
ALTER TABLE stagebook_workspace.login_throttle ENABLE ROW LEVEL SECURITY;
ALTER TABLE stagebook_workspace.login_throttle FORCE ROW LEVEL SECURITY;

CREATE POLICY venue_scope ON stagebook_workspace.login_throttle TO stagebook_workspace_access
  USING (venue_id = stagebook_workspace.venue()) WITH CHECK (venue_id = stagebook_workspace.venue());
CREATE POLICY expired_only ON stagebook_workspace.login_throttle AS RESTRICTIVE FOR DELETE TO stagebook_workspace_access
  USING (expires_at <= now());

GRANT SELECT, INSERT, UPDATE, DELETE ON stagebook_workspace.login_throttle TO stagebook_workspace_access;

COMMIT;
