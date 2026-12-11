-- Apply first in an isolated database. Keep operational roles separate from import roles.
BEGIN;
CREATE SCHEMA stagebook_migration;
REVOKE ALL ON SCHEMA stagebook_migration FROM PUBLIC;

CREATE ROLE stagebook_migration_import NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA stagebook_migration TO stagebook_migration_import;

CREATE TABLE stagebook_migration.import_scope (
  login_role name PRIMARY KEY,
  venue_id uuid NOT NULL
);
REVOKE ALL ON stagebook_migration.import_scope FROM PUBLIC;

CREATE FUNCTION stagebook_migration.import_venue() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT venue_id FROM stagebook_migration.import_scope WHERE login_role = session_user::name
$$;
REVOKE ALL ON FUNCTION stagebook_migration.import_venue() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stagebook_migration.import_venue() TO stagebook_migration_import;

CREATE TABLE stagebook_migration.baselines (
  venue_id uuid PRIMARY KEY,
  revision bigint NOT NULL CHECK (revision BETWEEN 0 AND 9007199254740991),
  format_version smallint NOT NULL CHECK (format_version = 1),
  workspace_envelope jsonb NOT NULL,
  payout_envelope jsonb NOT NULL,
  archive_envelope jsonb NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE stagebook_migration.baselines ENABLE ROW LEVEL SECURITY;
ALTER TABLE stagebook_migration.baselines FORCE ROW LEVEL SECURITY;
CREATE POLICY venue_baseline_read ON stagebook_migration.baselines FOR SELECT TO stagebook_migration_import
  USING (venue_id = stagebook_migration.import_venue());
CREATE POLICY venue_baseline_import ON stagebook_migration.baselines FOR INSERT TO stagebook_migration_import
  WITH CHECK (venue_id = stagebook_migration.import_venue());

GRANT SELECT, INSERT ON stagebook_migration.baselines TO stagebook_migration_import;
COMMIT;
