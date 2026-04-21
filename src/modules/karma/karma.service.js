const pool = require('../../config/db');

async function awardXP(userId, pingId, eventType, xpDelta) {
  await pool.query(
    `INSERT INTO karma_events (user_id, ping_id, event_type, xp_delta)
     VALUES ($1, $2, $3, $4)`,
    [userId, pingId, eventType, xpDelta]
  );
  await pool.query(
    `UPDATE users SET karma_xp = karma_xp + $1 WHERE id = $2`,
    [xpDelta, userId]
  );
}

module.exports = { awardXP };
