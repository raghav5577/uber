-- Uber Database Schema (PostgreSQL / Supabase)
-- Safe to run repeatedly

-- Users: Authentication, profile & role (rider, driver, admin)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'rider' CHECK (role IN ('rider', 'driver', 'admin')),
  rating NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  trips INTEGER NOT NULL DEFAULT 0,
  home_area TEXT,
  avatar TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ensure profile columns exist if table was already created
ALTER TABLE users ADD COLUMN IF NOT EXISTS rating NUMERIC(3,2) NOT NULL DEFAULT 5.00;
ALTER TABLE users ADD COLUMN IF NOT EXISTS trips INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS home_area TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Query performance indexes for users
CREATE INDEX IF NOT EXISTS users_email_idx ON users (email);
CREATE INDEX IF NOT EXISTS users_phone_idx ON users (phone);
CREATE INDEX IF NOT EXISTS users_role_idx ON users (role);

-- Drivers: Availability, fleet vehicle and profile state
CREATE TABLE IF NOT EXISTS drivers (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL DEFAULT 'Driver Partner',
  email             TEXT UNIQUE,
  phone             TEXT,
  vehicle           TEXT NOT NULL DEFAULT 'Sedan',
  plate             TEXT NOT NULL DEFAULT 'DL 01 AB 1234',
  tier              TEXT NOT NULL DEFAULT 'uber_go',
  vehicle_type      TEXT NOT NULL DEFAULT 'car',
  rating            NUMERIC(3,2) NOT NULL DEFAULT 4.90,
  trips             INTEGER NOT NULL DEFAULT 0,
  today_earnings    NUMERIC(10,2) NOT NULL DEFAULT 0,
  today_trips       INTEGER NOT NULL DEFAULT 0,
  acceptance_rate   TEXT NOT NULL DEFAULT '95%',
  cancellation_rate TEXT NOT NULL DEFAULT '2.0%',
  online_hours      TEXT NOT NULL DEFAULT '0.0h',
  stationed_area    TEXT,
  current_lat       DOUBLE PRECISION,
  current_lng       DOUBLE PRECISION,
  heading           INTEGER DEFAULT 0,
  status            TEXT NOT NULL DEFAULT 'available'
                    CHECK (status IN ('available', 'inRide', 'offline')),
  metadata          JSONB NOT NULL DEFAULT '{}',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ensure driver columns exist if table was already created
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT 'Driver Partner';
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS email TEXT UNIQUE;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS vehicle TEXT NOT NULL DEFAULT 'Sedan';
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS plate TEXT NOT NULL DEFAULT 'DL 01 AB 1234';
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS tier TEXT NOT NULL DEFAULT 'uber_go';
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS vehicle_type TEXT NOT NULL DEFAULT 'car';
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS rating NUMERIC(3,2) NOT NULL DEFAULT 4.90;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS trips INTEGER NOT NULL DEFAULT 0;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS today_earnings NUMERIC(10,2) NOT NULL DEFAULT 0;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS today_trips INTEGER NOT NULL DEFAULT 0;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS acceptance_rate TEXT NOT NULL DEFAULT '95%';
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS cancellation_rate TEXT NOT NULL DEFAULT '2.0%';
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS online_hours TEXT NOT NULL DEFAULT '0.0h';
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS stationed_area TEXT;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS current_lat DOUBLE PRECISION;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS current_lng DOUBLE PRECISION;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS heading INTEGER DEFAULT 0;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS drivers_status_idx ON drivers (status);
CREATE INDEX IF NOT EXISTS drivers_tier_idx ON drivers (tier);
CREATE INDEX IF NOT EXISTS drivers_vehicle_type_idx ON drivers (vehicle_type);

-- Rides: Tracks single ride from quote to completion
CREATE TABLE IF NOT EXISTS rides (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rider_id     TEXT NOT NULL,
  driver_id    TEXT REFERENCES drivers(id),
  fare         NUMERIC(10,2) NOT NULL CHECK (fare >= 0),
  eta          INTEGER NOT NULL CHECK (eta >= 0),
  source       JSONB NOT NULL,
  destination  JSONB NOT NULL,
  status       TEXT NOT NULL DEFAULT 'fare-estimated'
               CHECK (status IN ('fare-estimated', 'requested', 'accepted',
                                 'completed', 'no-driver-found')),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Query performance indexes for rides
CREATE INDEX IF NOT EXISTS rides_rider_idx  ON rides (rider_id, created_at DESC);
CREATE INDEX IF NOT EXISTS rides_driver_idx ON rides (driver_id);
CREATE INDEX IF NOT EXISTS rides_status_idx ON rides (status);

-- Concurrency Safety: A driver can hold at most ONE open ride (offered or in-progress)
CREATE UNIQUE INDEX IF NOT EXISTS one_open_ride_per_driver
  ON rides (driver_id)
  WHERE driver_id IS NOT NULL AND status IN ('requested', 'accepted');

-- Enable Row Level Security (RLS) to lock down public API access
ALTER TABLE users   ENABLE ROW LEVEL SECURITY;
ALTER TABLE drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE rides   ENABLE ROW LEVEL SECURITY;
