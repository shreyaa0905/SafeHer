const { Server } = require('socket.io');
const { allowedOrigins } = require('./config/env');
const { authenticateToken } = require('./middleware/authMiddleware');
const realtime = require('./services/realtime');

// The socket only carries events from server to client. Clients used to be able to
// join any room and broadcast locations for any user; nothing in the app relied on
// that, so no client event is accepted any more. Emergencies go through REST.
const createSocketServer = (httpServer) => {
  const io = new Server(httpServer, {
    cors: { origin: allowedOrigins(), methods: ['GET', 'POST'] },
    maxHttpBufferSize: 10 * 1024
  });

  io.use(async (socket, next) => {
    try {
      const session = await authenticateToken(socket.handshake.auth?.token);
      socket.data.userId = session.userId;
      socket.data.expiresAt = session.expiresAt;
      next();
    } catch (error) {
      const unauthorized = error.status === 401;
      const failure = new Error(unauthorized ? 'unauthorized' : 'unavailable');
      failure.data = { code: unauthorized ? 'SESSION_INVALID' : 'SERVICE_UNAVAILABLE' };
      next(failure);
    }
  });

  io.on('connection', (socket) => {
    socket.join(realtime.room(socket.data.userId));
    // Do not keep a connection alive longer than the login it was opened with.
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, socket.data.expiresAt - Date.now()));
    expiry.unref();
    socket.on('disconnect', () => clearTimeout(expiry));
  });

  realtime.attach(io);
  return io;
};

module.exports = createSocketServer;
