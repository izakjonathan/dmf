-- Disposable PostgreSQL only. Switch to the actual restricted principal after fixture setup.
INSERT INTO stagebook_control.venues VALUES
 ('00000000-0000-0000-0000-000000000011','Fictional Venue A'),
 ('00000000-0000-0000-0000-000000000012','Fictional Venue B');
INSERT INTO stagebook_control.memberships VALUES
 ('00000000-0000-0000-0000-000000000011','fictional-admin','admin'),
 ('00000000-0000-0000-0000-000000000012','fictional-admin','booker'),
 ('00000000-0000-0000-0000-000000000011','fictional-booker','booker'),
 ('00000000-0000-0000-0000-000000000011','fictional-finance','finance'),
 ('00000000-0000-0000-0000-000000000011','fictional-staff','staff');
INSERT INTO stagebook_control.bands VALUES
 ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000041','Fictional other band');
SET SESSION AUTHORIZATION stagebook_control_runtime;
BEGIN;
SET LOCAL ROLE control_directory;
DO $$ BEGIN
 IF EXISTS (SELECT FROM stagebook_control.venues) OR EXISTS (SELECT FROM stagebook_control.bands) THEN
  RAISE EXCEPTION 'Anonymous access allowed';
 END IF;
END $$;
SELECT set_config('stagebook.actor','fictional-admin',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM stagebook_control.venues) <> 2 OR (SELECT count(*) FROM stagebook_control.memberships) <> 2 THEN
  RAISE EXCEPTION 'Could not discover own memberships';
 END IF;
 IF EXISTS (SELECT FROM stagebook_control.bands) THEN RAISE EXCEPTION 'Unscoped directory access'; END IF;
END $$;
SELECT set_config('stagebook.venue','00000000-0000-0000-0000-000000000011',true);
DO $$ BEGIN
 IF EXISTS (SELECT FROM stagebook_control.bands) THEN RAISE EXCEPTION 'Cross-venue read with dual membership'; END IF;
 BEGIN
  INSERT INTO stagebook_control.bands VALUES ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000042','Forbidden');
  RAISE EXCEPTION 'Cross-venue write with dual membership';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
INSERT INTO stagebook_control.bands VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000042','Fictional local band');
INSERT INTO stagebook_control.musicians (venue_id,id,display_name,instrument,note) VALUES
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000021','Fictional player','Guitar','Synthetic note');
INSERT INTO stagebook_control.band_members VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000042','00000000-0000-0000-0000-000000000021');
COMMIT;
BEGIN;
SET LOCAL ROLE control_directory;
DO $$ BEGIN
 IF EXISTS (SELECT FROM stagebook_control.musicians) THEN RAISE EXCEPTION 'Identity leaked between transactions'; END IF;
END $$;
SELECT set_config('stagebook.venue','00000000-0000-0000-0000-000000000011',true), set_config('stagebook.actor','fictional-booker',true);
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM stagebook_control.musicians WHERE instrument='Guitar' AND note='Synthetic note') OR
    (SELECT count(*) FROM stagebook_control.band_members) <> 1 THEN RAISE EXCEPTION 'Directory data did not persist'; END IF;
 UPDATE stagebook_control.musicians SET instrument='Bass';
 IF NOT FOUND THEN RAISE EXCEPTION 'Booker edit denied'; END IF;
 BEGIN
  INSERT INTO stagebook_control.band_members VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000041','00000000-0000-0000-0000-000000000021');
  RAISE EXCEPTION 'Cross-venue link allowed';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
COMMIT;
BEGIN;
SET LOCAL ROLE control_directory;
SELECT set_config('stagebook.venue','00000000-0000-0000-0000-000000000011',true), set_config('stagebook.actor','fictional-finance',true);
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM stagebook_control.musicians WHERE instrument='Bass') THEN RAISE EXCEPTION 'Finance read denied'; END IF;
 UPDATE stagebook_control.musicians SET instrument='Forbidden';
 IF FOUND THEN RAISE EXCEPTION 'Finance musician edit allowed'; END IF;
 DELETE FROM stagebook_control.band_members;
 IF FOUND THEN RAISE EXCEPTION 'Finance unlink allowed'; END IF;
 BEGIN
  INSERT INTO stagebook_control.bands VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000043','Forbidden');
  RAISE EXCEPTION 'Finance create allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('stagebook.actor','fictional-staff',true);
DO $$ BEGIN
 IF EXISTS (SELECT FROM stagebook_control.musicians) THEN RAISE EXCEPTION 'Staff read allowed'; END IF;
END $$;
ROLLBACK;
RESET SESSION AUTHORIZATION;
