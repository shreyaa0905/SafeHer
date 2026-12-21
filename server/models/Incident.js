const mongoose = require('mongoose');

// One emergency, with a record of every contact we tried to reach.
// "submitted" means Twilio accepted the message. "delivery" is filled in later, when
// the carrier reports back. Some carriers never do, so it can stay null.
const notificationSchema = new mongoose.Schema({
  contactId: String,
  name: String,
  phone: String,
  status: { type: String, enum: ['pending', 'submitted', 'failed'], default: 'pending' },
  errorCode: String,
  // false for problems a retry cannot fix, such as an invalid number.
  retryable: { type: Boolean, default: true },
  attempts: { type: Number, default: 0 },
  lastAttemptAt: Date,
  sid: String,
  delivery: { type: String, enum: ['delivered', 'undelivered', null], default: null },
  // How often the carrier dropped this alert after Twilio had accepted it.
  bounces: { type: Number, default: 0 },
  // true once any alert of this incident was delivered, so they are also told "safe".
  reached: { type: Boolean, default: false }
});

const incidentSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['sos', 'journey'], required: true },
  status: { type: String, enum: ['active', 'cancelled', 'safe'], default: 'active' },
  journey: { type: mongoose.Schema.Types.ObjectId, ref: 'Journey', default: null },
  destination: String,
  expectedAt: Date,
  // PIN of the journey that raised this incident, if any.
  pinHash: { type: String, default: null, select: false },
  // null means unknown. recordedAt tells contacts how fresh the position is.
  location: {
    type: new mongoose.Schema({
      latitude: Number, longitude: Number, recordedAt: Date,
      source: { type: String, enum: ['device', 'last_known'] }
    }, { _id: false }),
    default: null
  },
  notifications: [notificationSchema],
  nearbyAlerted: { type: Number, default: 0 },
  triggeredAt: { type: Date, default: Date.now },
  lastAlertAt: Date,
  endedAt: Date,
  // Only one worker may send at a time, until this moment.
  leaseUntil: { type: Date, default: () => new Date(0) },
  // When the scheduler should (re)try sending. null means nothing left to do.
  nextDispatchAt: { type: Date, default: null },
  dispatchAttempts: { type: Number, default: 0 },
  // When the scheduler should ask Twilio about delivery. null means nothing to ask.
  nextDeliveryCheckAt: { type: Date, default: null },
  deliveryChecks: { type: Number, default: 0 }
});

// The database itself guarantees a single active emergency per user.
incidentSchema.index({ user: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
incidentSchema.index({ user: 1, triggeredAt: -1 });
incidentSchema.index({ status: 1, nextDispatchAt: 1 });
incidentSchema.index({ nextDeliveryCheckAt: 1 });

module.exports = mongoose.model('Incident', incidentSchema);
