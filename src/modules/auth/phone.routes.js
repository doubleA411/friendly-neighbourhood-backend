const express = require('express');
const router = express.Router();
const phoneController = require('./phone.controller');

// Step 1: Send OTP to phone number
router.post('/init', phoneController.initPhone);

// Step 2: Verify OTP, register/login user
router.post('/verify', phoneController.verifyPhone);

module.exports = router;
