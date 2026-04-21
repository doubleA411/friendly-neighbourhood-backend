const express = require('express');
const router = express.Router();
const authController = require('./auth.controller');

// Step 1: Trigger Aadhaar OTP
router.post('/aadhaar/init', authController.initAadhaar);

// Step 2: Verify OTP, complete registration
router.post('/aadhaar/verify', authController.verifyAadhaar);

module.exports = router;
