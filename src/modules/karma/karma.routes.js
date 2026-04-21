const express = require('express');
const router = express.Router();
const pool = require('../../config/db');
const authenticate = require('../../middleware/authenticate');

router.use(authenticate);

const BADGE_DEFS = [
  { key: 'night_owl',       name: 'Night Owl',       desc: '10 after-dark helps',        icon: 'moon',  check: (e) => e.filter(r => { const h = new Date(r.created_at).getHours(); return (h >= 22 || h < 6) && r.event_type === 'help_given'; }).length >= 10 },
  { key: 'first_responder', name: 'First Responder',  desc: '5 QR-verified completions',  icon: 'bolt',  check: (e) => e.filter(r => r.event_type === 'qr_verified').length >= 5 },
  { key: 'quiet_hero',      name: 'Quiet Hero',       desc: '10 clean handshakes',        icon: 'mask',  check: (e) => e.filter(r => r.event_type === 'help_given').length >= 10 },
  { key: 'adyar_regular',   name: 'Adyar Regular',    desc: '20 total helps given',       icon: 'pin',   check: (e) => e.filter(r => r.event_type === 'help_given').length >= 20 },
];

// GET /karma/me — returns XP, alias, helps_given, earned badges, and recent events
router.get('/me', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT event_type, xp_delta, created_at
       FROM karma_events WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 50`,
      [req.user.id]
    );

    const helps_given = rows.filter(r => r.event_type === 'help_given').length;
    const badges = BADGE_DEFS.map(({ key, name, desc, icon, check }) => ({
      key, name, desc, icon, earned: check(rows),
    }));

    return res.json({
      karma_xp: req.user.karma_xp,
      alias: req.user.alias,
      helps_given,
      badges,
      events: rows,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch karma' });
  }
});

module.exports = router;
