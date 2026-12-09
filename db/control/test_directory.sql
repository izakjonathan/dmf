-- Disposable CI database only.
BEGIN;
INSERT INTO stagebook_control.venues VALUES ('00000000-0000-0000-0000-000000000011','Demo A'),('00000000-0000-0000-0000-000000000012','Demo B');
INSERT INTO stagebook_control.memberships VALUES ('00000000-0000-0000-0000-000000000011','demo-admin','admin'),('00000000-0000-0000-0000-000000000011','demo-finance','finance'),('00000000-0000-0000-0000-000000000011','demo-staff','staff');
INSERT INTO stagebook_control.musicians VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000021','Demo A musician'),('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000022','Demo B musician');
SET LOCAL ROLE control_directory;
SELECT set_config('stagebook.venue','00000000-0000-0000-0000-000000000011',true);
SELECT set_config('stagebook.actor','demo-admin',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM stagebook_control.musicians) <> 1 THEN RAISE EXCEPTION 'Tenant isolation failed'; END IF;
 INSERT INTO stagebook_control.musicians VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000023','Demo new musician');
 BEGIN
 INSERT INTO stagebook_control.musicians VALUES ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000024','Forbidden');
 RAISE EXCEPTION 'Cross tenant write allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('stagebook.actor','demo-finance',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM stagebook_control.musicians) <> 2 THEN RAISE EXCEPTION 'Finance read failed'; END IF;
 UPDATE stagebook_control.musicians SET display_name='Forbidden';
 IF FOUND THEN RAISE EXCEPTION 'Finance update allowed'; END IF;
END $$;
SELECT set_config('stagebook.actor','demo-staff',true);
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM stagebook_control.musicians) THEN RAISE EXCEPTION 'Staff read allowed'; END IF;
END $$;
ROLLBACK;
