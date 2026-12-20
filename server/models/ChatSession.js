const mongoose = require('mongoose');

// Chat history is kept on the server so a client cannot forge earlier AI replies.
const chatSessionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  messages: [{ _id: false, role: { type: String, enum: ['user', 'assistant'] }, content: String }],
  updatedAt: { type: Date, default: Date.now }
});

// Conversations can be sensitive: MongoDB deletes them after 24 hours of inactivity.
chatSessionSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

module.exports = mongoose.model('ChatSession', chatSessionSchema);
