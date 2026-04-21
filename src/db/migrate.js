require('dotenv').config();
const pool = require('../config/db');

const migration = `
  CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
  CREATE EXTENSION IF NOT EXISTS postgis;

  CREATE TYPE urgency_level AS ENUM ('critical', 'standard');
  CREATE TYPE ping_status AS ENUM ('open', 'accepted', 'resolved', 'cancelled');

  CREATE TABLE IF NOT EXISTS banned_hashes (
    aadhaar_hash TEXT PRIMARY KEY,
    reason       TEXT,
    banned_at    TIMESTAMPTZ DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS users (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    firebase_uid TEXT UNIQUE NOT NULL,
    aadhaar_hash TEXT UNIQUE NOT NULL,
    alias        TEXT UNIQUE NOT NULL,
    karma_xp     INTEGER DEFAULT 0,
    created_at   TIMESTAMPTZ DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS pings (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    requester_id UUID NOT NULL REFERENCES users(id),
    responder_id UUID REFERENCES users(id),
    title        TEXT NOT NULL,
    description  TEXT,
    category     TEXT,
    urgency      urgency_level NOT NULL DEFAULT 'standard',
    location     GEOGRAPHY(POINT, 4326) NOT NULL,
    status       ping_status NOT NULL DEFAULT 'open',
    created_at   TIMESTAMPTZ DEFAULT NOW(),
    resolved_at  TIMESTAMPTZ
  );

  CREATE INDEX IF NOT EXISTS pings_location_idx ON pings USING GIST (location);
  CREATE INDEX IF NOT EXISTS pings_status_idx ON pings (status);

  CREATE TABLE IF NOT EXISTS karma_events (
    id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id    UUID NOT NULL REFERENCES users(id),
    ping_id    UUID REFERENCES pings(id),
    event_type TEXT NOT NULL,
    xp_delta   INTEGER NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS ping_reports (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ping_id     UUID NOT NULL REFERENCES pings(id),
    reporter_id UUID NOT NULL REFERENCES users(id),
    reason      TEXT NOT NULL,
    created_at  TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (ping_id, reporter_id)
  );
`;

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query(migration);
    console.log('Migration complete.');
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
