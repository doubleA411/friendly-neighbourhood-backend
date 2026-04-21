const jwt = require('jsonwebtoken');
const pool = require('../../config/db');
const karmaService = require('../karma/karma.service');
const { getIO } = require('../../config/socket');

const QR_EXPIRY = '10m';
// In-memory one-time-use set (use Redis in production)
const usedTokens = new Set();

// POST /pings/:id/generate — Requester generates QR
async function generateQR(req, res) {
  const { id: pingId } = req.params;

  try {
    const { rows } = await pool.query(
      `SELECT * FROM pings WHERE id = $1 AND requester_id = $2 AND status = 'accepted'`,
      [pingId, req.user.id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: 'Ping not found or not in accepted state' });
    }

    const token = jwt.sign(
      { ping_id: pingId, requester_id: req.user.id, type: 'qr_handshake' },
      process.env.JWT_SECRET,
      { expiresIn: QR_EXPIRY }
    );

    return res.json({ token });
  } catch (err) {
    console.error('generateQR error:', err.message);
    return res.status(500).json({ error: 'Failed to generate QR' });
  }
}

// POST /pings/:id/scan — Responder scans QR
async function scanQR(req, res) {
  const { id: pingId } = req.params;
  const { token } = req.body;

  if (!token) return res.status(400).json({ error: 'Token is required' });

  if (usedTokens.has(token)) {
    return res.status(409).json({ error: 'QR code already used' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);

    if (payload.type !== 'qr_handshake' || payload.ping_id !== pingId) {
      return res.status(400).json({ error: 'Invalid QR token' });
    }

    // Confirm responder matches the ping
    const { rows } = await pool.query(
      `SELECT * FROM pings WHERE id = $1 AND responder_id = $2 AND status = 'accepted'`,
      [pingId, req.user.id]
    );

    if (!rows.length) {
      return res.status(403).json({ error: 'You are not the responder for this ping' });
    }

    const ping = rows[0];

    // Mark token as used
    usedTokens.add(token);

    // Resolve ping
    await pool.query(
      `UPDATE pings SET status = 'resolved', resolved_at = NOW() WHERE id = $1`,
      [pingId]
    );

    // Award XP to both parties
    await karmaService.awardXP(ping.requester_id, pingId, 'help_received', 10);
    await karmaService.awardXP(ping.responder_id, pingId, 'help_given', 50);
    await karmaService.awardXP(ping.responder_id, pingId, 'qr_verified', 25);

    // Broadcast resolution so all feeds remove this ping in real time
    getIO().emit('ping:resolved', { ping_id: pingId });

    return res.json({ message: 'Handshake complete. Help confirmed!' });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(400).json({ error: 'QR code has expired' });
    }
    console.error('scanQR error:', err.message);
    return res.status(500).json({ error: 'Failed to process QR scan' });
  }
}

module.exports = { generateQR, scanQR };
