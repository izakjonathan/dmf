-- Sandbox only; apply after 001_draft.sql as migration owner.
BEGIN;
CREATE ROLE control_directory NOLOGIN NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA stagebook_control TO control_directory;
GRANT SELECT ON stagebook_control.memberships TO control_directory;
GRANT SELECT, INSERT, UPDATE ON stagebook_control.musicians, stagebook_control.bands TO control_directory;
GRANT SELECT, INSERT, DELETE ON stagebook_control.band_members TO control_directory;
-- These transaction-local settings MUST be set exclusively by a trusted server
-- after authentication. Never expose database credentials or arbitrary SQL to clients.
CREATE POLICY own_membership ON stagebook_control.memberships FOR SELECT TO control_directory
 USING (user_id = current_setting('stagebook.actor',true) AND venue_id::text = current_setting('stagebook.venue',true));
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['musicians','bands','band_members'] LOOP
 EXECUTE format('CREATE POLICY directory_read ON stagebook_control.%I FOR SELECT TO control_directory USING (EXISTS (SELECT 1 FROM stagebook_control.memberships m WHERE m.venue_id = %I.venue_id AND m.role IN (''admin'',''booker'',''finance'')))',t,t);
 EXECUTE format('CREATE POLICY directory_insert ON stagebook_control.%I FOR INSERT TO control_directory WITH CHECK (EXISTS (SELECT 1 FROM stagebook_control.memberships m WHERE m.venue_id = %I.venue_id AND m.role IN (''admin'',''booker'')))',t,t);
 EXECUTE format('CREATE POLICY directory_update ON stagebook_control.%I FOR UPDATE TO control_directory USING (EXISTS (SELECT 1 FROM stagebook_control.memberships m WHERE m.venue_id = %I.venue_id AND m.role IN (''admin'',''booker''))) WITH CHECK (EXISTS (SELECT 1 FROM stagebook_control.memberships m WHERE m.venue_id = %I.venue_id AND m.role IN (''admin'',''booker'')))',t,t,t);
 END LOOP;
END $$;
CREATE POLICY directory_unlink ON stagebook_control.band_members FOR DELETE TO control_directory
 USING (EXISTS (SELECT 1 FROM stagebook_control.memberships m WHERE m.venue_id = band_members.venue_id AND m.role IN ('admin','booker')));
COMMIT;
