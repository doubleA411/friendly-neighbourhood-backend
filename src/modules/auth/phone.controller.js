const axios = require('axios');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const pool = require('../../config/db');
const admin = require('../../config/firebase');
const generateAlias = require('../../utils/aliasGenerator');

const FIREBASE_API_KEY = process.env.FIREBASE_WEB_API_KEY;
const IS_MOCK = process.env.NODE_ENV !== 'production' && !FIREBASE_API_KEY;
const MOCK_OTP = '123456';

// Hash phone number — never store raw
function hashPhone(phone) {
  return crypto.createHash('sha256').update(phone).digest('hex');
}

// Step 1: Send OTP via Firebase
async function initPhone(req, res) {
  const { phone } = req.body;
  if (!phone || !/^\+[1-9]\d{7,14}$/.test(phone)) {
    return res.status(400).json({ error: 'Enter a valid phone number with country code (e.g. +919876543210)' });
  }

  try {
    // Check blacklist
    const phoneHash = hashPhone(phone);
    const { rows } = await pool.query(
      'SELECT 1 FROM banned_hashes WHERE aadhaar_hash = $1',
      [phoneHash]
    );
    if (rows.length) {
      return res.status(403).json({ error: 'This identity is permanently banned.' });
    }

    if (IS_MOCK) {
      console.log(`[MOCK] Phone OTP for ${phone}: ${MOCK_OTP}`);
      return res.json({ session_info: `mock_session_${phone}`, mock: true });
    }

    // Firebase REST API — send SMS OTP
    const response = await axios.post(
      `https://identitytoolkit.googleapis.com/v1/accounts:sendVerificationCode?key=${FIREBASE_API_KEY}`,
      { phoneNumber: phone, recaptchaToken: 'ignored' }
    );

    return res.json({ session_info: response.data.sessionInfo });
  } catch (err) {
    console.error('Phone init error:', err.response?.data || err.message);
    return res.status(500).json({ error: 'Failed to send OTP' });
  }
}

// Step 2: Verify OTP and register/login
async function verifyPhone(req, res) {
  const { phone, otp, session_info } = req.body;
  if (!phone || !otp || !session_info) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  try {
    let firebaseUid;

    if (IS_MOCK) {
      if (otp !== MOCK_OTP) {
        return res.status(400).json({ error: `Invalid OTP. Use ${MOCK_OTP} in mock mode.` });
      }
      firebaseUid = hashPhone(phone);
    } else {
      // Firebase REST API — verify OTP
      const response = await axios.post(
        `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPhoneNumber?key=${FIREBASE_API_KEY}`,
        { sessionInfo: session_info, code: otp }
      );

      // Verify the returned Firebase ID token
      const decoded = await admin.auth().verifyIdToken(response.data.idToken);
      firebaseUid = decoded.uid;
    }

    const phoneHash = hashPhone(phone);

    // Check if user already exists
    const existing = await pool.query(
      'SELECT * FROM users WHERE aadhaar_hash = $1',
      [phoneHash]
    );

    let user;
    if (existing.rows.length) {
      user = existing.rows[0];
    } else {
      // Generate unique alias
      let alias;
      let attempts = 0;
      while (attempts < 10) {
        alias = generateAlias();
        const collision = await pool.query('SELECT 1 FROM users WHERE alias = $1', [alias]);
        if (!collision.rows.length) break;
        attempts++;
      }

      // Create/get Firebase user
      let fbUser;
      try {
        fbUser = await admin.auth().createUser({ uid: firebaseUid });
      } catch (err) {
        if (err.code === 'auth/uid-already-exists') {
          fbUser = await admin.auth().getUser(firebaseUid);
        } else throw err;
      }

      const { rows } = await pool.query(
        `INSERT INTO users (firebase_uid, aadhaar_hash, alias)
         VALUES ($1, $2, $3) RETURNING *`,
        [fbUser.uid, phoneHash, alias]
      );
      user = rows[0];
    }

    const token = jwt.sign({ user_id: user.id }, process.env.JWT_SECRET, { expiresIn: '30d' });

    return res.json({
      firebase_token: token,
      alias: user.alias,
      karma_xp: user.karma_xp,
    });
  } catch (err) {
    console.error('Phone verify error:', err.message);
    return res.status(500).json({ error: 'Verification failed' });
  }
}

module.exports = { initPhone, verifyPhone };
