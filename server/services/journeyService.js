const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Journey = require('../models/Journey');
const Incident = require('../models/Incident');
const sms = require('../config/smsService');
const sos = require('./sosService');
const { verifySecret } = require('./secretService');
const { safeError } = require('../utils/log');
const ApiError = require('../utils/ApiError');

const MINUTE = 60 * 1000;
const GRACE_MINUTES = 5;
const LEASE_MS = 60 * 1000;

const start = async (userId, { destination, etaMinutes, safePin }) => {
  const user = await User.findById(userId).select('trustedContacts').lean();
  if (!user?.trustedContacts?.length) {
    throw new ApiError(422, 'NO_TRUSTED_CONTACTS', 'Add at least one trusted contact first, otherwise nobody can be alerted');
  }
  const pinHash = await bcrypt.hash(safePin, 10);
  const startedAt = new Date();
  const eta = new Date(startedAt.getTime() + etaMinutes * MINUTE);
  try {
    return await Journey.create({
      user: userId,
      destination,
      etaMinutes,
      startedAt,
      eta,
      escalateAt: new Date(eta.getTime() + GRACE_MINUTES * MINUTE),
      pinHash
    });
  } catch (error) {
    // The unique index allows one open journey, so the current PIN cannot be replaced.
    if (sos.isDuplicateKey(error)) throw new ApiError(409, 'JOURNEY_ACTIVE', 'You already have an active journey');
    throw error;
  }
};

const finish = async (userId, secret, status) => {
  const open = await Journey.findOne({ user: userId, open: true }).select('+pinHash').lean();
  if (!open) throw new ApiError(400, 'NO_ACTIVE_JOURNEY', 'No active journey found');
  await verifySecret(userId, secret, [open.pinHash]);

  // Atomic: once this succeeds the journey can no longer be escalated.
  const before = await Journey.findOneAndUpdate(
    { _id: open._id, open: true },
    { $set: { open: false, status, endedAt: new Date() } },
    { returnDocument: 'before' }
  ).lean();
  if (!before) throw new ApiError(409, 'NO_ACTIVE_JOURNEY', 'This journey has already ended');

  const user = await User.findById(userId).select('name trustedContacts').lean();
  if (before.status === 'escalated') {
    const result = await sos.closeIncident(
      { $or: [{ journey: before._id }, { _id: before.incident }] }, status === 'arrived' ? 'safe' : 'cancelled', user.name
    );
    if (result) return result;
  }
  if (status === 'arrived') return sos.notifyAll(user.trustedContacts, sms.sendSafeAlert, user.name);
  return { contactsTotal: 0, contactsNotified: 0 };
};

const getOpen = (userId) => Journey.findOne({ user: userId, open: true }).lean();

const remind = async (journey) => {
  const user = await User.findById(journey.user).select('phone').lean();
  const result = user ? await sms.sendJourneyReminder(user.phone, journey.destination) : { success: false };
  await Journey.updateOne({ _id: journey._id }, { $set: { reminder: result.success ? 'submitted' : 'failed' } });
};

const escalate = async (journey) => {
  const user = await User.findById(journey.user).lean();
  if (!user) {
    await Journey.updateOne({ _id: journey._id }, { $set: { open: false, status: 'cancelled', endedAt: new Date() } });
    return;
  }
  let incident = sos.buildIncident(user, {
    type: 'journey',
    journey: journey._id,
    destination: journey.destination,
    expectedAt: journey.eta,
    pinHash: journey.pinHash,
    location: sos.chooseLocation(user, null)
  });
  let created = true;
  try {
    await incident.save();
  } catch (error) {
    if (!sos.isDuplicateKey(error)) throw error;
    // An SOS is already active (or this is a retry after a crash): reuse it.
    created = false;
    incident = await Incident.findOne({ user: user._id, status: 'active' });
    if (!incident) throw new Error('active incident ended while escalating');
  }
  // If arrival was confirmed a moment ago the journey is closed: do not alert anyone.
  const linked = await Journey.updateOne({ _id: journey._id, open: true }, { $set: { incident: incident._id } });
  if (!linked.matchedCount) {
    if (created) await Incident.deleteOne({ _id: incident._id });
    return;
  }
  // A reused incident already alerts the same contacts, with its own retries.
  if (created && await Incident.exists({ _id: incident._id, status: 'active' })) await sos.dispatch(incident, user);
};

const claimAll = async (claimOne, limit = 25) => {
  const items = [];
  while (items.length < limit) {
    const item = await claimOne();
    if (!item) break;
    items.push(item);
  }
  return items;
};

// One failing journey is logged and never affects the others.
const runAll = (items, work, label) => Promise.all(items.map((item) => work(item)
  .catch((error) => console.error(`Journey ${label} failed: ${safeError(error)}`))));

const runDueReminders = async () => {
  const items = await claimAll(() => {
    const now = new Date();
    return Journey.findOneAndUpdate(
      { open: true, status: 'active', reminder: 'pending', eta: { $lte: now }, escalateAt: { $gt: now } },
      { $set: { reminder: 'sending' } },
      { returnDocument: 'after' }
    ).lean();
  });
  await runAll(items, remind, 'reminder');
  return items.length;
};

const runDueEscalations = async () => {
  const items = await claimAll(() => {
    const now = new Date();
    return Journey.findOneAndUpdate(
      { open: true, incident: null, escalateAt: { $lte: now }, leaseUntil: { $lte: now } },
      { $set: { status: 'escalated', leaseUntil: new Date(now.getTime() + LEASE_MS) } },
      { returnDocument: 'after' }
    ).select('+pinHash').lean();
  });
  await runAll(items, escalate, 'escalation');
  return items.length;
};

module.exports = { start, finish, getOpen, runDueReminders, runDueEscalations, GRACE_MINUTES };
