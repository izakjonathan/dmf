-- DESIGN DRAFT ONLY. Never apply to production or import real records.
BEGIN;
CREATE SCHEMA stagebook_control;
CREATE TABLE stagebook_control.venues (
 id uuid PRIMARY KEY, name text NOT NULL
);
CREATE TABLE stagebook_control.memberships (
 venue_id uuid REFERENCES stagebook_control.venues(id), user_id text NOT NULL,
 role text NOT NULL CHECK(role IN ('admin','booker','finance','staff')),
 PRIMARY KEY(venue_id,user_id)
);
CREATE TABLE stagebook_control.musicians (
 venue_id uuid REFERENCES stagebook_control.venues(id), id uuid NOT NULL,
 display_name text NOT NULL, PRIMARY KEY(venue_id,id)
);
CREATE TABLE stagebook_control.bands (
 venue_id uuid REFERENCES stagebook_control.venues(id), id uuid NOT NULL,
 name text NOT NULL, PRIMARY KEY(venue_id,id)
);
CREATE TABLE stagebook_control.band_members (
 venue_id uuid NOT NULL, band_id uuid NOT NULL, musician_id uuid NOT NULL,
 PRIMARY KEY(venue_id,band_id,musician_id),
 FOREIGN KEY(venue_id,band_id) REFERENCES stagebook_control.bands(venue_id,id),
 FOREIGN KEY(venue_id,musician_id) REFERENCES stagebook_control.musicians(venue_id,id)
);
CREATE TABLE stagebook_control.bookings (
 venue_id uuid NOT NULL, id uuid NOT NULL, band_id uuid NOT NULL,
 performance_date date NOT NULL, starts_at timestamptz NOT NULL,
 agreed_fee_minor bigint NOT NULL CHECK(agreed_fee_minor>=0),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(venue_id,id),
 FOREIGN KEY(venue_id,band_id) REFERENCES stagebook_control.bands(venue_id,id)
);
CREATE TABLE stagebook_control.honoraria (
 venue_id uuid NOT NULL, id uuid NOT NULL, booking_id uuid NOT NULL, musician_id uuid NOT NULL,
 fee_minor bigint NOT NULL CHECK(fee_minor>=0),
 attendance text NOT NULL DEFAULT 'pending' CHECK(attendance IN ('pending','attended','absent','exception')),
 PRIMARY KEY(venue_id,id), UNIQUE(venue_id,booking_id,musician_id),
 FOREIGN KEY(venue_id,booking_id) REFERENCES stagebook_control.bookings(venue_id,id),
 FOREIGN KEY(venue_id,musician_id) REFERENCES stagebook_control.musicians(venue_id,id)
);
CREATE TABLE stagebook_control.agreements (
 venue_id uuid NOT NULL, id uuid NOT NULL, honorarium_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision>0), fee_minor bigint NOT NULL CHECK(fee_minor>=0),
 document_digest text NOT NULL, venue_signed_at timestamptz, musician_signed_at timestamptz,
 PRIMARY KEY(venue_id,id), UNIQUE(venue_id,honorarium_id,revision),
 FOREIGN KEY(venue_id,honorarium_id) REFERENCES stagebook_control.honoraria(venue_id,id),
 CHECK(musician_signed_at IS NULL OR (venue_signed_at IS NOT NULL AND musician_signed_at>=venue_signed_at))
);
CREATE TABLE stagebook_control.payment_events (
 venue_id uuid NOT NULL, id uuid NOT NULL, honorarium_id uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor<>0), actual_paid_date date NOT NULL,
 idempotency_key text NOT NULL, recorded_by text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(venue_id,id), UNIQUE(venue_id,idempotency_key),
 FOREIGN KEY(venue_id,honorarium_id) REFERENCES stagebook_control.honoraria(venue_id,id)
);
CREATE TABLE stagebook_control.audit_events (
 venue_id uuid REFERENCES stagebook_control.venues(id), id uuid NOT NULL,
 actor_id text NOT NULL, entity_type text NOT NULL, entity_id uuid NOT NULL,
 action text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(venue_id,id)
);
-- Deny by default until reviewed policies and non-owner application roles exist.
DO $$ DECLARE t text; BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='stagebook_control' LOOP
 EXECUTE format('ALTER TABLE stagebook_control.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE stagebook_control.%I FORCE ROW LEVEL SECURITY',t);
 END LOOP;
END $$;
COMMIT;
