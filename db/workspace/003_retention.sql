BEGIN;
CREATE ROLE stagebook_workspace_retention NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT stagebook_workspace_access TO stagebook_workspace_retention;
GRANT DELETE ON stagebook_workspace.payouts TO stagebook_workspace_retention;

ALTER TABLE stagebook_workspace.audit DROP CONSTRAINT audit_action_check;
ALTER TABLE stagebook_workspace.audit ADD CONSTRAINT audit_action_check
  CHECK (action IN ('contract_read', 'payout_reveal', 'booking_created', 'contact_submitted', 'venue_signed',
    'attendance_recorded', 'musician_submitted', 'contract_issued', 'musician_signed', 'payment_recorded', 'retention_run'));
ALTER TABLE stagebook_workspace.audit DROP CONSTRAINT audit_actor_check;
ALTER TABLE stagebook_workspace.audit ADD CONSTRAINT audit_actor_check CHECK (actor IN ('admin', 'receipt', 'contact', 'musician', 'system'));

CREATE FUNCTION stagebook_workspace.commit_retention(
  expected bigint, sealed jsonb, retired_ids jsonb
) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY INVOKER
SET search_path = pg_catalog
AS $$
  WITH saved AS (
    UPDATE stagebook_workspace.state
    SET revision = expected + 1, envelope = sealed, updated_at = now()
    WHERE venue_id = stagebook_workspace.venue() AND revision = expected
    RETURNING venue_id
  ), payout_delete AS (
    DELETE FROM stagebook_workspace.payouts AS payout USING saved
    WHERE payout.venue_id = saved.venue_id
      AND musician_id IN (SELECT jsonb_array_elements_text(retired_ids))
  ), audit_write AS (
    INSERT INTO stagebook_workspace.audit (venue_id, action, actor)
    SELECT venue_id, 'retention_run', 'system' FROM saved
  )
  SELECT EXISTS (SELECT 1 FROM saved)
$$;
REVOKE ALL ON FUNCTION stagebook_workspace.commit_retention(bigint, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION stagebook_workspace.commit_retention(bigint, jsonb, jsonb) TO stagebook_workspace_retention;
COMMIT;
