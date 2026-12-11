BEGIN;

CREATE TABLE stagebook_workspace.reporting_archive (
  venue_id uuid PRIMARY KEY REFERENCES stagebook_workspace.state(venue_id),
  envelope jsonb NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE stagebook_workspace.report_exports (
  venue_id uuid NOT NULL REFERENCES stagebook_workspace.state(venue_id),
  exported_at timestamptz NOT NULL DEFAULT now(),
  report text NOT NULL CHECK (report IN (
    'skat-monthly', 'skat-annual', 'kk-first-half', 'kk-annual', 'honorarium-clips', 'accountant'
  )),
  reporting_year text CHECK (
    (report IN ('honorarium-clips', 'accountant') AND reporting_year IS NULL)
    OR (report NOT IN ('honorarium-clips', 'accountant') AND reporting_year IS NOT NULL AND reporting_year ~ '^[1-9][0-9]{3}$')
  )
);

ALTER TABLE stagebook_workspace.reporting_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE stagebook_workspace.reporting_archive FORCE ROW LEVEL SECURITY;
CREATE POLICY venue_scope ON stagebook_workspace.reporting_archive TO stagebook_workspace_access, stagebook_workspace_seed
  USING (venue_id = stagebook_workspace.venue()) WITH CHECK (venue_id = stagebook_workspace.venue());

ALTER TABLE stagebook_workspace.report_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE stagebook_workspace.report_exports FORCE ROW LEVEL SECURITY;
CREATE POLICY venue_scope ON stagebook_workspace.report_exports FOR INSERT TO stagebook_workspace_access
  WITH CHECK (venue_id = stagebook_workspace.venue());

GRANT SELECT ON stagebook_workspace.reporting_archive TO stagebook_workspace_access, stagebook_workspace_seed;
GRANT INSERT ON stagebook_workspace.reporting_archive TO stagebook_workspace_seed;
GRANT INSERT ON stagebook_workspace.report_exports TO stagebook_workspace_access;

COMMIT;
