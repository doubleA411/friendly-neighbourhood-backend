const pool = require('../../config/db');
const { getIO } = require('../../config/socket');

// GET /pings/feed?lat=xx&lng=yy
async function getFeed(req, res) {
  const { lat, lng } = req.query;
  if (!lat || !lng) {
    return res.status(400).json({ error: 'lat and lng are required' });
  }

  try {
    // Weighted sort: Critical (all 2km) > Nearby standard (500m) > Others (2km), then by distance
    const { rows } = await pool.query(
      `SELECT
        p.id, p.title, p.description, p.category, p.urgency, p.status,
        p.created_at,
        u.alias AS requester_alias,
        ROUND(ST_Distance(p.location, ST_MakePoint($1, $2)::geography)) AS distance_meters,
        ST_Y(p.location::geometry) AS lat,
        ST_X(p.location::geometry) AS lng
       FROM pings p
       JOIN users u ON u.id = p.requester_id
       WHERE p.status = 'open'
         AND p.requester_id != $3
         AND ST_DWithin(p.location, ST_MakePoint($1, $2)::geography, 2000)
       ORDER BY
         CASE WHEN p.urgency = 'critical' THEN 0 ELSE 1 END,
         CASE WHEN ST_DWithin(p.location, ST_MakePoint($1, $2)::geography, 500) THEN 0 ELSE 1 END,
         distance_meters ASC`,
      [lng, lat, req.user.id]
    );

    return res.json({ pings: rows });
  } catch (err) {
    console.error('getFeed error:', err.message);
    return res.status(500).json({ error: 'Failed to fetch feed' });
  }
}

// POST /pings
async function createPing(req, res) {
  const { title, description, category, urgency, lat, lng } = req.body;
  if (!title) {
    return res.status(400).json({ error: 'title is required' });
  }

  const hasLocation = lat != null && lng != null;

  try {
    const { rows } = await pool.query(
      `INSERT INTO pings (requester_id, title, description, category, urgency, location)
       VALUES ($1, $2, $3, $4, $5, ${hasLocation ? 'ST_MakePoint($6, $7)::geography' : 'NULL'})
       RETURNING id, title, description, category, urgency, status, created_at`,
      hasLocation
        ? [req.user.id, title, description, category, urgency || 'standard', lng, lat]
        : [req.user.id, title, description, category, urgency || 'standard']
    );

    const ping = rows[0];

    getIO().emit('ping:new', {
      ...ping,
      requester_alias: req.user.alias,
      ...(hasLocation && { lat: parseFloat(lat), lng: parseFloat(lng) }),
    });

    return res.status(201).json({ ping });
  } catch (err) {
    console.error('createPing error:', err.message);
    return res.status(500).json({ error: 'Failed to create ping' });
  }
}

// POST /pings/:id/accept
async function acceptPing(req, res) {
  const { id } = req.params;

  try {
    const { rows } = await pool.query(
      `UPDATE pings SET status = 'accepted', responder_id = $1
       WHERE id = $2 AND status = 'open' AND requester_id != $1
       RETURNING *`,
      [req.user.id, id]
    );

    if (!rows.length) {
      return res.status(409).json({ error: 'Ping not available or already accepted' });
    }

    getIO().to(`ping:${id}`).emit('ping:accepted', { ping_id: id, responder_alias: req.user.alias });
    getIO().to(`user:${rows[0].requester_id}`).emit('ping:accepted', { ping_id: id, responder_alias: req.user.alias });

    return res.json({ ping: rows[0] });
  } catch (err) {
    console.error('acceptPing error:', err.message);
    return res.status(500).json({ error: 'Failed to accept ping' });
  }
}

// POST /pings/:id/cancel
async function cancelPing(req, res) {
  const { id } = req.params;

  try {
    const { rows } = await pool.query(
      `UPDATE pings SET status = 'cancelled'
       WHERE id = $1 AND requester_id = $2 AND status = 'open'
       RETURNING id`,
      [id, req.user.id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: 'Ping not found or cannot be cancelled' });
    }

    return res.json({ message: 'Ping cancelled' });
  } catch (err) {
    console.error('cancelPing error:', err.message);
    return res.status(500).json({ error: 'Failed to cancel ping' });
  }
}

// GET /pings/responding — pings the current user has accepted as responder (status = accepted)
async function getRespondingPings(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT p.id, p.title, p.category, p.urgency, p.status, p.created_at,
              u.alias AS requester_alias
       FROM pings p
       JOIN users u ON u.id = p.requester_id
       WHERE p.responder_id = $1 AND p.status = 'accepted'
       ORDER BY p.created_at DESC`,
      [req.user.id]
    );
    return res.json({ pings: rows });
  } catch (err) {
    console.error('getRespondingPings error:', err.message);
    return res.status(500).json({ error: 'Failed to fetch active responses' });
  }
}

// GET /pings/mine
async function getMyPings(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT id, title, category, urgency, status, created_at
       FROM pings
       WHERE requester_id = $1
       ORDER BY created_at DESC
       LIMIT 30`,
      [req.user.id]
    );
    return res.json({ pings: rows });
  } catch (err) {
    console.error('getMyPings error:', err.message);
    return res.status(500).json({ error: 'Failed to fetch your pings' });
  }
}

// POST /pings/:id/report
async function reportPing(req, res) {
  const { id } = req.params;
  const { reason } = req.body;
  if (!reason) return res.status(400).json({ error: 'reason is required' });

  try {
    await pool.query(
      `INSERT INTO ping_reports (ping_id, reporter_id, reason)
       VALUES ($1, $2, $3)
       ON CONFLICT (ping_id, reporter_id) DO NOTHING`,
      [id, req.user.id, reason]
    );
    return res.json({ message: 'Report received' });
  } catch (err) {
    console.error('reportPing error:', err.message);
    return res.status(500).json({ error: 'Failed to submit report' });
  }
}

module.exports = { getFeed, createPing, acceptPing, cancelPing, getMyPings, getRespondingPings, reportPing };
