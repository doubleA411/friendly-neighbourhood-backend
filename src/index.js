require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const jwt = require('jsonwebtoken');

const pool = require('./config/db');
const { initSocket } = require('./config/socket');
const registerChatHandlers = require('./modules/chat/chat.handler');

const authRoutes = require('./modules/auth/auth.routes');
const phoneRoutes = require('./modules/auth/phone.routes');
const pingsRoutes = require('./modules/pings/pings.routes');
const qrRoutes = require('./modules/qr/qr.routes');
const karmaRoutes = require('./modules/karma/karma.routes');

const app = express();
const server = http.createServer(app);

// Socket.io
const io = initSocket(server);

// Main namespace auth — allows personal room subscription for ping:accepted notifications
io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('Missing token'));
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const { rows } = await pool.query('SELECT id, alias FROM users WHERE id = $1', [decoded.user_id]);
    if (!rows.length) return next(new Error('User not found'));
    socket.user = rows[0];
    next();
  } catch {
    next(new Error('Unauthorized'));
  }
});

io.on('connection', (socket) => {
  // Join personal room so requester receives ping:accepted events
  socket.join(`user:${socket.user.id}`);
});

registerChatHandlers(io);

// Middleware
app.use(helmet());
app.use(cors());
app.use(morgan('dev'));
app.use(express.json());

// Routes
app.use('/auth', authRoutes);
app.use('/auth/phone', phoneRoutes);
app.use('/pings', pingsRoutes);
app.use('/pings', qrRoutes);
app.use('/karma', karmaRoutes);

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
