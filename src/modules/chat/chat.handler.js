const pool = require('../../config/db');
const jwt = require('jsonwebtoken');
const maskPII = require('../../utils/piiMasker');
const { moderateText } = require('../moderation/moderation.service');

// Socket.io handler — attached to io instance in index.js
function registerChatHandlers(io) {
  const chatNamespace = io.of('/chat');

  chatNamespace.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Missing token'));

    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const { rows } = await pool.query(
        'SELECT * FROM users WHERE id = $1',
        [decoded.user_id]
      );
      if (!rows.length) return next(new Error('User not found'));
      socket.user = rows[0];
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  chatNamespace.on('connection', (socket) => {
    // Join a chat room (tied to a ping)
    socket.on('join:room', async ({ room_id }) => {
      // Verify user is requester or responder for this ping
      const { rows } = await pool.query(
        `SELECT id FROM pings
         WHERE id = $1 AND (requester_id = $2 OR responder_id = $2) AND status = 'accepted'`,
        [room_id, socket.user.id]
      );
      if (!rows.length) {
        socket.emit('error', { message: 'Not authorized for this room' });
        return;
      }
      socket.join(room_id);
      socket.emit('room:joined', { room_id });
    });

    // Send a message
    socket.on('message:send', async ({ room_id, text }) => {
      if (!text?.trim()) return;

      // PII masking
      const masked = maskPII(text.trim());

      // AI moderation
      const isSafe = await moderateText(masked);
      if (!isSafe) {
        socket.emit('message:blocked', { reason: 'Content violates community guidelines' });
        return;
      }

      const message = {
        from: socket.user.alias,
        text: masked,
        timestamp: new Date().toISOString(),
      };

      chatNamespace.to(room_id).emit('message:new', message);
    });

    // Quick reply
    socket.on('quickreply:send', ({ room_id, reply_key }) => {
      const QUICK_REPLIES = {
        im_here: "I'm here",
        on_my_way: 'On my way',
        task_finished: 'Task Finished',
        need_5_min: 'Need 5 more minutes',
      };

      const text = QUICK_REPLIES[reply_key];
      if (!text) return;

      chatNamespace.to(room_id).emit('message:new', {
        from: socket.user.alias,
        text,
        timestamp: new Date().toISOString(),
        is_quick_reply: true,
      });
    });

    socket.on('disconnect', () => {});
  });
}

module.exports = registerChatHandlers;
