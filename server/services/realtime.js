// Socket.io access for the rest of the app. A user's room can only be joined by
// the server, after it has verified that user's token (see socket.js).
let io = null;
const room = (userId) => `user:${userId}`;

module.exports = {
  room,
  attach: (server) => { io = server; },
  emitToUser: (userId, event, payload) => { if (io) io.to(room(userId)).emit(event, payload); },
  isOnline: (userId) => Boolean(io?.sockets.adapter.rooms.get(room(userId))?.size),
  disconnectUser: (userId) => { if (io) io.in(room(userId)).disconnectSockets(true); }
};
