const mongoose = require('mongoose');

// Deadlines are stored as dates, so they survive restarts and deployments.
const journeySchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  destination: { type: String, required: true },
  etaMinutes: { type: Number, required: true },
  startedAt: { type: Date, required: true },
  eta: { type: Date, required: true },
  escalateAt: { type: Date, required: true },
  pinHash: { type: String, required: true, select: false },
  status: { type: String, enum: ['active', 'escalated', 'arrived', 'cancelled'], default: 'active' },
  // true while active or escalated, false once finished.
  open: { type: Boolean, default: true },
  reminder: { type: String, enum: ['pending', 'sending', 'submitted', 'failed'], default: 'pending' },
  incident: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident', default: null },
  leaseUntil: { type: Date, default: () => new Date(0) },
  endedAt: Date
});

journeySchema.index({ user: 1 }, { unique: true, partialFilterExpression: { open: true } });
journeySchema.index({ open: 1, escalateAt: 1 });
journeySchema.index({ open: 1, eta: 1 });

module.exports = mongoose.model('Journey', journeySchema);
