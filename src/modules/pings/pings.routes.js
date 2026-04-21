const express = require('express');
const router = express.Router();
const pingsController = require('./pings.controller');
const authenticate = require('../../middleware/authenticate');

router.use(authenticate);

router.get('/feed', pingsController.getFeed);
router.get('/mine', pingsController.getMyPings);
router.get('/responding', pingsController.getRespondingPings);
router.post('/', pingsController.createPing);
router.post('/:id/accept', pingsController.acceptPing);
router.post('/:id/cancel', pingsController.cancelPing);
router.post('/:id/report', pingsController.reportPing);

module.exports = router;
