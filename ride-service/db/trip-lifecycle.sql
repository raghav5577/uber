-- Run in the same transaction as schema.sql. Both APIs share this database.
SELECT pg_advisory_xact_lock(725347151);

CREATE TABLE IF NOT EXISTS active_trips (
  id TEXT PRIMARY KEY,
  rider_id TEXT NOT NULL,
  rider_name TEXT,
  rider_email TEXT,
  rider_phone TEXT,
  rider_rating TEXT,
  driver_id TEXT,
  driver_name TEXT,
  tier TEXT,
  fare NUMERIC(10,2) NOT NULL CHECK (fare >= 0),
  otp TEXT,
  pin TEXT,
  status TEXT NOT NULL,
  source JSONB NOT NULL,
  destination JSONB NOT NULL,
  route_coordinates JSONB,
  car_position JSONB,
  call_state JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE active_trips ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ;
ALTER TABLE active_trips ADD COLUMN IF NOT EXISTS tracking_started_at TIMESTAMPTZ;
ALTER TABLE active_trips ADD COLUMN IF NOT EXISTS rider_settled_at TIMESTAMPTZ;
ALTER TABLE active_trips ADD COLUMN IF NOT EXISTS driver_settled_at TIMESTAMPTZ;
ALTER TABLE active_trips ADD COLUMN IF NOT EXISTS lifecycle_note TEXT;
ALTER TABLE active_trips ADD COLUMN IF NOT EXISTS rider_payment JSONB;
ALTER TABLE rides ADD COLUMN IF NOT EXISTS lifecycle_note TEXT;
ALTER TABLE rides ADD COLUMN IF NOT EXISTS offer_expires_at TIMESTAMPTZ;
ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_status_check;
ALTER TABLE rides ADD CONSTRAINT rides_status_check CHECK (
  status IN ('fare-estimated', 'requested', 'accepted', 'completed', 'no-driver-found', 'cancelled')
);
DROP INDEX IF EXISTS one_open_ride_per_driver;

-- One reservation namespace for fleet bookings and ride-service offers.
CREATE TABLE IF NOT EXISTS trip_reservations (
  source TEXT NOT NULL CHECK (source IN ('rides', 'active_trips')),
  trip_id TEXT NOT NULL,
  rider_id TEXT NOT NULL UNIQUE,
  driver_id TEXT UNIQUE REFERENCES drivers(id),
  PRIMARY KEY (source, trip_id)
);
ALTER TABLE trip_reservations ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS trip_identities (id TEXT PRIMARY KEY);
ALTER TABLE trip_identities ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS trip_credits (
  trip_id TEXT PRIMARY KEY,
  driver_id TEXT NOT NULL,
  fare NUMERIC(10,2) NOT NULL,
  credited_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE trip_credits ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS trip_lifecycle_migrations (version INTEGER PRIMARY KEY);
ALTER TABLE trip_lifecycle_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE active_trips ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION trip_is_open(state TEXT) RETURNS BOOLEAN
LANGUAGE SQL IMMUTABLE AS $$
  SELECT state IN ('searching', 'requested', 'accepted', 'arrived', 'in_progress')
$$;

CREATE OR REPLACE FUNCTION trip_has_driver(state TEXT) RETURNS BOOLEAN
LANGUAGE SQL IMMUTABLE AS $$
  SELECT state IN ('accepted', 'arrived', 'in_progress')
$$;

LOCK TABLE rides, active_trips IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  trip RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM trip_lifecycle_migrations WHERE version = 1) THEN
    RETURN;
  END IF;

  -- Resolve legacy local rider IDs by an unambiguous account email.
  UPDATE active_trips t SET rider_id = u.id::text
  FROM users u
  WHERE trip_is_open(t.status) AND u.role = 'rider'
    AND lower(t.rider_email) = lower(u.email)
    AND (SELECT count(*) FROM users WHERE lower(email) = lower(u.email)) = 1
    AND NOT EXISTS (SELECT 1 FROM users a WHERE a.id::text = t.rider_id);

  -- The old browser published the same booking to both APIs. Keep its fleet
  -- lifecycle and retain the linked ride-service row, even if already terminal.
  UPDATE rides r SET status = 'cancelled', lifecycle_note = 'fleet_mirror'
  WHERE trip_is_open(r.status)
    AND EXISTS (SELECT 1 FROM active_trips t WHERE t.id::text = r.id::text);

  -- A completed ride-service record is evidence that its fleet mirror ended.
  UPDATE active_trips t SET
    status = CASE WHEN t.driver_id = r.driver_id AND t.rider_id = r.rider_id
                  THEN 'completed' ELSE 'cancelled' END,
    ended_at = now(), lifecycle_note = 'completed_ride_mirror'
  FROM rides r
  WHERE r.id::text = t.id::text AND r.status = 'completed' AND trip_is_open(t.status);

  -- An abandoned search can expire. A lone assigned trip has no reliable
  -- heartbeat in the old data, so its age alone cannot prove it ended.
  UPDATE active_trips
  SET status = 'cancelled', ended_at = now(), lifecycle_note = 'abandoned_or_invalid'
  WHERE trip_is_open(status) AND (
    NULLIF(btrim(rider_id), '') IS NULL
    OR (NOT trip_has_driver(status) AND created_at < now() - INTERVAL '3 hours')
    OR (trip_has_driver(status) AND NOT EXISTS (SELECT 1 FROM drivers WHERE id = driver_id))
  );
  UPDATE rides SET status = 'cancelled', lifecycle_note = 'abandoned_search'
  WHERE status = 'requested' AND created_at < now() - INTERVAL '3 hours';

  -- Active fleet searches were broadcasts. A preassigned display driver
  -- never amounted to an acceptance.
  UPDATE active_trips SET driver_id = NULL, driver_name = NULL
  WHERE status IN ('searching', 'requested');

  FOR trip IN
    SELECT * FROM (
      SELECT 'active_trips' AS source, id::text AS id, rider_id, driver_id, status, created_at, updated_at
      FROM active_trips WHERE trip_is_open(status)
      UNION ALL
      SELECT 'rides', id::text, rider_id, driver_id, status, created_at, created_at
      FROM rides WHERE trip_is_open(status)
    ) candidates
    ORDER BY CASE status WHEN 'in_progress' THEN 4 WHEN 'arrived' THEN 3
                         WHEN 'accepted' THEN 2 ELSE 1 END DESC,
             updated_at DESC NULLS LAST, created_at DESC NULLS LAST, source, id
  LOOP
    INSERT INTO trip_reservations (source, trip_id, rider_id, driver_id)
    VALUES (trip.source, trip.id, trip.rider_id, trip.driver_id)
    ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN
      IF trip.source = 'rides' THEN
        UPDATE rides SET status = 'cancelled', lifecycle_note = 'duplicate_open_trip'
        WHERE id = trip.id::uuid;
      ELSE
        UPDATE active_trips
        SET status = 'cancelled', ended_at = now(), lifecycle_note = 'duplicate_open_trip'
        WHERE id::text = trip.id;
      END IF;
    END IF;
  END LOOP;

  -- Preserve historical balances and records. The old counters cannot tell
  -- which historical payments were credited or how often.
  UPDATE active_trips SET ended_at = COALESCE(updated_at, created_at, now())
  WHERE status IN ('completed', 'cancelled', 'no-driver-found') AND ended_at IS NULL;

  WITH occupied AS (
    SELECT driver_id FROM active_trips WHERE trip_has_driver(status)
    UNION
    SELECT driver_id FROM rides WHERE trip_has_driver(status)
  )
  UPDATE drivers d
  SET status = CASE WHEN o.driver_id IS NULL THEN 'available' ELSE 'inRide' END,
      updated_at = now()
  FROM drivers existing LEFT JOIN occupied o ON o.driver_id = existing.id
  WHERE d.id = existing.id
    AND ((o.driver_id IS NULL AND d.status = 'inRide')
      OR (o.driver_id IS NOT NULL AND d.status <> 'inRide'));

  INSERT INTO trip_identities (id)
  SELECT id::text FROM rides UNION SELECT id::text FROM active_trips
  ON CONFLICT DO NOTHING;
  UPDATE rides SET offer_expires_at = now() WHERE status = 'requested' AND driver_id IS NOT NULL;

  INSERT INTO trip_lifecycle_migrations VALUES (1);
END;
$$;

-- Trips already underway have no saved animation clock from the old clients.
UPDATE active_trips SET tracking_started_at = statement_timestamp()
WHERE status = 'in_progress' AND tracking_started_at IS NULL;

CREATE OR REPLACE FUNCTION guard_trip_lifecycle() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Trip history must be retained' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF (TG_TABLE_NAME = 'rides' AND NEW.status <> 'fare-estimated') OR
       (TG_TABLE_NAME = 'active_trips' AND (
         NEW.status NOT IN ('searching', 'requested') OR NEW.driver_id IS NOT NULL
       )) THEN
      RAISE EXCEPTION 'Invalid initial trip state' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.rider_id IS DISTINCT FROM OLD.rider_id THEN
    RAISE EXCEPTION 'Trip identity is immutable' USING ERRCODE = '23514';
  END IF;
  IF (trip_has_driver(OLD.status) OR OLD.status IN ('completed', 'cancelled', 'no-driver-found'))
     AND NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
    RAISE EXCEPTION 'Trip driver is immutable after acceptance' USING ERRCODE = '23514';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (TG_TABLE_NAME = 'rides' AND (
      (OLD.status = 'fare-estimated' AND NEW.status = 'requested')
      OR (OLD.status = 'requested' AND NEW.status IN ('accepted', 'no-driver-found', 'cancelled'))
      OR (OLD.status = 'accepted' AND NEW.status = 'completed')
    )) OR
    (TG_TABLE_NAME = 'active_trips' AND (
      (OLD.status IN ('searching', 'requested') AND NEW.status IN ('accepted', 'no-driver-found', 'cancelled'))
      OR (OLD.status = 'accepted' AND NEW.status IN ('arrived', 'cancelled'))
      OR (OLD.status = 'arrived' AND NEW.status IN ('in_progress', 'cancelled'))
      OR (OLD.status = 'in_progress' AND NEW.status = 'completed')
    ))
  ) THEN
    RAISE EXCEPTION 'Invalid trip transition from % to %', OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;
  IF NEW.fare IS DISTINCT FROM OLD.fare THEN
    RAISE EXCEPTION 'Trip fare is immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_TABLE_NAME = 'active_trips' THEN
    IF NEW.status IN ('searching', 'requested') AND NEW.driver_id IS NOT NULL THEN
      RAISE EXCEPTION 'A fleet search cannot have an assigned driver' USING ERRCODE = '23514';
    END IF;
    IF NEW.pin IS DISTINCT FROM OLD.pin OR NEW.otp IS DISTINCT FROM OLD.otp THEN
      RAISE EXCEPTION 'Trip PIN is immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.status <> 'in_progress' AND NEW.status = 'in_progress' THEN
      NEW.tracking_started_at := statement_timestamp();
    END IF;
    IF trip_is_open(OLD.status) AND NOT trip_is_open(NEW.status) THEN
      NEW.ended_at := now();
      NEW.call_state := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION apply_trip_lifecycle() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  previous_status TEXT;
  previous_driver TEXT;
  availability TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO trip_identities VALUES (NEW.id::text);
  ELSE
    previous_status := OLD.status;
    previous_driver := OLD.driver_id;
    IF NEW.status = OLD.status AND NEW.driver_id IS NOT DISTINCT FROM OLD.driver_id THEN
      RETURN NEW;
    END IF;
  END IF;
  IF trip_has_driver(NEW.status) AND NEW.driver_id IS NULL THEN
    RAISE EXCEPTION 'An accepted trip requires a driver' USING ERRCODE = '23514';
  END IF;
  IF trip_is_open(NEW.status) AND NULLIF(btrim(NEW.rider_id), '') IS NULL THEN
    RAISE EXCEPTION 'An open trip requires a rider' USING ERRCODE = '23514';
  END IF;

  -- Serialize availability changes with acceptance and completion.
  PERFORM 1 FROM drivers WHERE id IN (previous_driver, NEW.driver_id) ORDER BY id FOR UPDATE;
  IF NEW.driver_id IS NOT NULL AND trip_is_open(NEW.status) AND
     (NEW.driver_id IS DISTINCT FROM previous_driver OR
       (trip_has_driver(NEW.status) AND NOT COALESCE(trip_has_driver(previous_status), false))) THEN
    SELECT status INTO availability FROM drivers WHERE id = NEW.driver_id;
    IF availability IS DISTINCT FROM 'available' THEN
      RAISE EXCEPTION 'Driver is not available' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF trip_is_open(NEW.status) THEN
    INSERT INTO trip_reservations (source, trip_id, rider_id, driver_id)
    VALUES (TG_TABLE_NAME, NEW.id::text, NEW.rider_id, NEW.driver_id)
    ON CONFLICT (source, trip_id) DO UPDATE SET driver_id = EXCLUDED.driver_id;
  ELSE
    DELETE FROM trip_reservations WHERE source = TG_TABLE_NAME AND trip_id = NEW.id::text;
  END IF;

  IF trip_has_driver(NEW.status) AND NOT COALESCE(trip_has_driver(previous_status), false) THEN
    UPDATE drivers SET status = 'inRide', updated_at = now() WHERE id = NEW.driver_id;
  ELSIF trip_has_driver(previous_status) AND NOT trip_is_open(NEW.status) THEN
    UPDATE drivers SET status = 'available', updated_at = now()
    WHERE id = NEW.driver_id AND status = 'inRide';
  END IF;

  IF NEW.status = 'completed' THEN
    INSERT INTO trip_credits (trip_id, driver_id, fare)
    VALUES (NEW.id::text, NEW.driver_id, NEW.fare) ON CONFLICT DO NOTHING;
    IF FOUND THEN
      UPDATE drivers SET today_earnings = today_earnings + NEW.fare,
        today_trips = today_trips + 1, trips = trips + 1, updated_at = now()
      WHERE id = NEW.driver_id;
      UPDATE users SET trips = trips + 1, updated_at = now()
      WHERE role = 'driver' AND (id::text = NEW.driver_id
        OR email = (SELECT email FROM drivers WHERE id = NEW.driver_id));
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE INDEX IF NOT EXISTS open_fleet_trips_created_at ON active_trips (created_at DESC, id)
WHERE trip_is_open(status);

DROP TRIGGER IF EXISTS guard_trip_lifecycle ON rides;
CREATE TRIGGER guard_trip_lifecycle BEFORE INSERT OR UPDATE OR DELETE ON rides
FOR EACH ROW EXECUTE FUNCTION guard_trip_lifecycle();
DROP TRIGGER IF EXISTS apply_trip_lifecycle ON rides;
CREATE TRIGGER apply_trip_lifecycle AFTER INSERT OR UPDATE ON rides
FOR EACH ROW EXECUTE FUNCTION apply_trip_lifecycle();
DROP TRIGGER IF EXISTS guard_trip_lifecycle ON active_trips;
CREATE TRIGGER guard_trip_lifecycle BEFORE INSERT OR UPDATE OR DELETE ON active_trips
FOR EACH ROW EXECUTE FUNCTION guard_trip_lifecycle();
DROP TRIGGER IF EXISTS apply_trip_lifecycle ON active_trips;
CREATE TRIGGER apply_trip_lifecycle AFTER INSERT OR UPDATE ON active_trips
FOR EACH ROW EXECUTE FUNCTION apply_trip_lifecycle();
