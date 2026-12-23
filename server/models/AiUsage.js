const mongoose = require('mongoose');

// One counter per day and key (for now only "global"), so the Gemini free quota is
// shared fairly and the count survives restarts. Old days are removed after a week.
const aiUsageSchema = new mongoose.Schema({
  day: { type: String, required: true }, // YYYY-MM-DD in India time
  key: { type: String, required: true },
  count: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
});

aiUsageSchema.index({ day: 1, key: 1 }, { unique: true });
aiUsageSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });

module.exports = mongoose.model('AiUsage', aiUsageSchema);
