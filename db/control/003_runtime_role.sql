-- Run only in the dedicated Control development database after 001 and 002.
-- Provision the login password separately through Neon; never commit credentials.
BEGIN;
CREATE ROLE stagebook_control_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
GRANT control_directory TO stagebook_control_runtime;
COMMIT;
-- The trusted server must use a transaction with SET LOCAL ROLE control_directory,
-- and parameterized set_config calls for the authenticated actor and authorized venue.
-- Do not grant membership in owner or administrative roles.
-- Enable LOGIN and provision credentials separately only after reviewing role grants.
