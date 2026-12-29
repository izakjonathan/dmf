-- More events in the audit trail: voided payments, cancelled bookings and changes to
-- musicians, venue details and the password. Apply before deploying the code that writes them.
BEGIN;
ALTER TABLE stagebook_workspace.audit
  DROP CONSTRAINT audit_action_check,
  ADD CONSTRAINT audit_action_check CHECK (action IN (
    'contract_read', 'payout_reveal', 'booking_created', 'contact_submitted', 'venue_signed',
    'attendance_recorded', 'musician_submitted', 'contract_issued', 'musician_signed', 'payment_recorded', 'retention_run',
    'payment_voided', 'booking_cancelled', 'musician_changed', 'musician_deleted', 'musician_restored', 'musicians_merged',
    'venue_changed', 'password_changed'));
COMMIT;
