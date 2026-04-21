const express = require('express');
const router = express.Router();
const qrController = require('./qr.controller');
const authenticate = require('../../middleware/authenticate');

router.use(authenticate);

// Requester generates QR token
router.post('/:id/generate', qrController.generateQR);

// Responder scans and submits QR token
router.post('/:id/scan', qrController.scanQR);

module.exports = router;
