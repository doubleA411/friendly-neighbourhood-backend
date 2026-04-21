const crypto = require('crypto');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const pool = require('../../config/db');
const admin = require('../../config/firebase');
const generateAlias = require('../../utils/aliasGenerator');

// Hash Aadhaar number — never store raw
function hashAadhaar(aadhaarNumber) {
  return crypto.createHash('sha256').update(aadhaarNumber).digest('hex');
}

const IS_MOCK = process.env.NODE_ENV !== 'production' && !process.env.AADHAAR_API_KEY;
const MOCK_OTP = '123456';

// Step 1: Trigger OTP via Digio/Signzy
async function initAadhaar(req, res) {
  const { aadhaar_number } = req.body;
  if (!aadhaar_number || !/^\d{12}$/.test(aadhaar_number)) {
    return res.status(400).json({ error: 'Invalid Aadhaar number' });
  }

  try {
    // Check blacklist before even triggering OTP
    const aadhaarHash = hashAadhaar(aadhaar_number);
    const { rows } = await pool.query(
      'SELECT 1 FROM banned_hashes WHERE aadhaar_hash = $1',
      [aadhaarHash]
    );
    if (rows.length) {
      return res.status(403).json({ error: 'This identity is permanently banned.' });
    }

    // MOCK MODE — skip Digio, return a fake transaction_id
    if (IS_MOCK) {
      console.log(`[MOCK] OTP for ${aadhaar_number}: ${MOCK_OTP}`);
      return res.json({ transaction_id: `mock_txn_${aadhaar_number}`, mock: true });
    }

    // Trigger OTP via KYC provider (Digio/Signzy)
    const response = await axios.post(
      `${process.env.AADHAAR_API_URL}/v2/client/kyc/initiate`,
      { aadhaar_number },
      {
        auth: {
          username: process.env.AADHAAR_API_KEY,
          password: process.env.AADHAAR_API_SECRET,
        },
      }
    );

    return res.json({ transaction_id: response.data.transaction_id });
  } catch (err) {
    console.error('Aadhaar init error:', err.message);
    return res.status(500).json({ error: 'Failed to initiate Aadhaar verification' });
  }
}

// Step 2: Verify OTP, register user, issue Firebase token
async function verifyAadhaar(req, res) {
  const { aadhaar_number, otp, transaction_id } = req.body;
  if (!aadhaar_number || !otp || !transaction_id) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  try {
    // MOCK MODE — accept only the mock OTP
    if (IS_MOCK) {
      if (otp !== MOCK_OTP) {
        return res.status(400).json({ error: `Invalid OTP. Use ${MOCK_OTP} in mock mode.` });
      }
    } else {
      // Verify OTP with KYC provider
      await axios.post(
        `${process.env.AADHAAR_API_URL}/v2/client/kyc/verify`,
        { transaction_id, otp },
        {
          auth: {
            username: process.env.AADHAAR_API_KEY,
            password: process.env.AADHAAR_API_SECRET,
          },
        }
      );
    }

    const aadhaarHash = hashAadhaar(aadhaar_number);

    // Check if user already exists
    const existing = await pool.query(
      'SELECT * FROM users WHERE aadhaar_hash = $1',
      [aadhaarHash]
    );

    let user;
    if (existing.rows.length) {
      user = existing.rows[0];
    } else {
      // Generate unique alias with collision retry
      let alias;
      let attempts = 0;
      while (attempts < 10) {
        alias = generateAlias();
        const collision = await pool.query(
          'SELECT 1 FROM users WHERE alias = $1',
          [alias]
        );
        if (!collision.rows.length) break;
        attempts++;
      }

      // Create Firebase user (get existing one if already created)
      let firebaseUser;
      try {
        firebaseUser = await admin.auth().createUser({ uid: aadhaarHash });
      } catch (err) {
        if (err.code === 'auth/uid-already-exists') {
          firebaseUser = await admin.auth().getUser(aadhaarHash);
        } else {
          throw err;
        }
      }

      const { rows } = await pool.query(
        `INSERT INTO users (firebase_uid, aadhaar_hash, alias)
         VALUES ($1, $2, $3) RETURNING *`,
        [firebaseUser.uid, aadhaarHash, alias]
      );
      user = rows[0];
    }

    // Issue our own JWT for API authentication
    const firebaseToken = jwt.sign(
      { user_id: user.id },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );

    return res.json({
      firebase_token: firebaseToken,
      alias: user.alias,
      karma_xp: user.karma_xp,
    });
  } catch (err) {
    console.error('Aadhaar verify error:', err.message);
    return res.status(500).json({ error: 'Verification failed' });
  }
}

module.exports = { initAadhaar, verifyAadhaar };
