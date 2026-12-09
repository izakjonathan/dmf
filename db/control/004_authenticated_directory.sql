-- Apply only to the Control development database using its migration role.
BEGIN;
ALTER TABLE stagebook_control.musicians
  ADD COLUMN instrument text NOT NULL DEFAULT '',
  ADD COLUMN note text NOT NULL DEFAULT '';

-- A verified subject can discover their own venue memberships. Directory access
-- stays constrained to the single selected venue for each transaction.
ALTER POLICY own_membership ON stagebook_control.memberships
  USING (user_id = current_setting('stagebook.actor',true) AND user_id <> '');
GRANT SELECT ON stagebook_control.venues TO control_directory;
CREATE POLICY member_venue ON stagebook_control.venues FOR SELECT TO control_directory
  USING (EXISTS (SELECT 1 FROM stagebook_control.memberships m WHERE m.venue_id = venues.id));

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['musicians','bands','band_members'] LOOP
    EXECUTE format('CREATE POLICY active_venue ON stagebook_control.%I AS RESTRICTIVE FOR ALL TO control_directory
      USING (venue_id::text = current_setting(''stagebook.venue'',true))
      WITH CHECK (venue_id::text = current_setting(''stagebook.venue'',true))',t);
  END LOOP;
END $$;
COMMIT;
