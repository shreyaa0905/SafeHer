const User = require('../models/User');
const Incident = require('../models/Incident');
const Journey = require('../models/Journey');
const sms = require('../config/smsService');
const realtime = require('./realtime');
const { verifySecret } = require('./secretService');
const getDistanceKm = require('../utils/distance');
const { boundingBoxFilter, parseCoords } = require('../utils/location');
const { safeError } = require('../utils/log');
const ApiError = require('../utils/ApiError');

const LEASE_MS = 60 * 1000; // longest time one worker may hold an incident
const RETRY_MS = 30 * 1000; // pause before failed messages are retried
const MAX_DISPATCHES = 4; // first attempt plus three automatic retries
// After each dispatch: how long to wait before every delivery check.
const DELIVERY_CHECK_MS = [20 * 1000, 60 * 1000, 3 * 60 * 1000, 10 * 60 * 1000];
const MAX_BOUNCES = 1; // a message the carrier dropped is sent one more time
const RESEND_COOLDOWN_MS = 2 * 60 * 1000;
const LAST_KNOWN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const NEARBY_KM = 5;

const isDuplicateKey = (error) => error?.code === 11000;
const logFailure = (what) => (error) => console.error(`${what} failed: ${safeError(error)}`);

const toNotifications = (contacts = []) => contacts.map((c) => ({
  contactId: String(c._id), name: c.name, phone: c.phone, status: 'pending', attempts: 0
}));

// A fresh device position if we have one, else a recent stored one, else null.
const chooseLocation = (user, coords) => {
  if (coords) return { ...coords, recordedAt: new Date(), source: 'device' };
  const stored = parseCoords(user.location);
  const recordedAt = user.locationUpdatedAt;
  if (!stored || !recordedAt || Date.now() - new Date(recordedAt) > LAST_KNOWN_MAX_AGE_MS) return null;
  return { ...stored, recordedAt, source: 'last_known' };
};

const describe = (incident) => {
  if (!incident) return { active: false };
  const list = incident.notifications || [];
  const count = (status) => list.filter((n) => n.status === status).length;
  return {
    active: incident.status === 'active',
    type: incident.type,
    triggeredAt: incident.triggeredAt,
    location: incident.location
      ? { latitude: incident.location.latitude, longitude: incident.location.longitude, source: incident.location.source }
      : null,
    contactsTotal: list.length,
    contactsAlerted: count('submitted'),
    contactsDelivered: list.filter((n) => n.status === 'submitted' && n.delivery === 'delivered').length,
    contactsFailed: count('failed'),
    contactsPending: count('pending'),
    contacts: list.map((n) => ({ name: n.name, status: n.status })),
    nearbyAlerted: incident.nearbyAlerted || 0
  };
};

const sendAlert = (incident, userName, phone) => (incident.type === 'journey'
  ? sms.sendJourneyAlert(phone, userName, incident.location, incident)
  : sms.sendSOSAlert(phone, userName, incident.location));

// Opted-in SOS only. Strangers get a position rounded to roughly 100 m, and only
// people who currently have the app open are counted.
const alertNearby = async (incident, user) => {
  if (!user.alertNearby || incident.location?.source !== 'device') return 0;
  const { latitude, longitude } = incident.location;
  const candidates = await User.find({
    _id: { $ne: user._id },
    locationUpdatedAt: { $gte: new Date(Date.now() - LAST_KNOWN_MAX_AGE_MS) },
    ...boundingBoxFilter(incident.location, NEARBY_KM)
  }).select('location').limit(500).lean();

  let reached = 0;
  for (const other of candidates) {
    const distance = getDistanceKm(latitude, longitude, other.location.latitude, other.location.longitude);
    if (distance <= NEARBY_KM && realtime.isOnline(other._id)) {
      realtime.emitToUser(other._id, 'sos:nearby', {
        message: 'Someone nearby needs help!',
        location: { latitude: Number(latitude.toFixed(3)), longitude: Number(longitude.toFixed(3)) },
        distance: `${distance.toFixed(1)} km away`,
        triggeredAt: incident.triggeredAt
      });
      reached += 1;
    }
  }
  return reached;
};

const awaitsDelivery = (n) => n.status === 'submitted' && Boolean(n.sid) && !n.delivery;

// Sends every unsent message of an incident whose lease we hold. Each result is
// stored as soon as it is known. Database problems never stop the sending.
const dispatch = async (incident, user, { automatic = false } = {}) => {
  const targets = incident.notifications.filter((n) => n.status !== 'submitted'
    && !(automatic && n.status === 'failed' && !n.retryable));
  const persisted = !incident.isNew;

  await Promise.all(targets.map(async (n) => {
    const result = await sendAlert(incident, user.name, n.phone);
    Object.assign(n, {
      status: result.success ? 'submitted' : 'failed',
      errorCode: result.success ? undefined : result.error,
      retryable: result.success || result.retryable !== false,
      attempts: (n.attempts || 0) + 1,
      lastAttemptAt: new Date(),
      sid: result.sid,
      delivery: null
    });
    if (!persisted) return;
    await Incident.updateOne({ _id: incident._id, 'notifications._id': n._id }, {
      $set: {
        'notifications.$.status': n.status,
        'notifications.$.errorCode': n.errorCode || null,
        'notifications.$.retryable': n.retryable,
        'notifications.$.attempts': n.attempts,
        'notifications.$.lastAttemptAt': n.lastAttemptAt,
        'notifications.$.sid': n.sid || null,
        'notifications.$.delivery': null
      }
    }).catch(logFailure('Saving an SMS result'));
  }));

  if (persisted) {
    const attempts = (incident.dispatchAttempts || 0) + 1;
    const retry = attempts < MAX_DISPATCHES && incident.notifications.some((n) => n.status === 'failed' && n.retryable);
    await Incident.updateOne({ _id: incident._id }, {
      $set: {
        leaseUntil: new Date(0),
        lastAlertAt: new Date(),
        dispatchAttempts: attempts,
        nextDispatchAt: retry ? new Date(Date.now() + RETRY_MS) : null,
        deliveryChecks: 0,
        nextDeliveryCheckAt: incident.notifications.some(awaitsDelivery) ? new Date(Date.now() + DELIVERY_CHECK_MS[0]) : null
      }
    }).catch(logFailure('Finishing an SOS dispatch'));
  }
  return incident;
};

const claim = (filter) => {
  const until = new Date(Date.now() + LEASE_MS);
  return Incident.findOneAndUpdate(
    { ...filter, status: 'active', leaseUntil: { $lte: new Date() } },
    { $set: { leaseUntil: until, nextDispatchAt: until } },
    { returnDocument: 'after' }
  );
};

const buildIncident = (user, fields) => {
  const until = new Date(Date.now() + LEASE_MS);
  // If the server dies right after this is saved, the scheduler picks it up.
  return new Incident({
    user: user._id,
    notifications: toNotifications(user.trustedContacts),
    leaseUntil: until,
    nextDispatchAt: until,
    ...fields
  });
};

// Another request is already sending: wait for its real outcome.
const waitForDispatch = async (incidentId, timeoutMs = 12000) => {
  const deadline = Date.now() + timeoutMs;
  let incident = await Incident.findById(incidentId);
  while (incident?.status === 'active' && incident.leaseUntil > new Date() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    incident = await Incident.findById(incidentId);
  }
  return incident;
};

// SOS pressed while one is already active. Messages that failed are always tried
// again. Everyone is messaged again only after the cooldown, or when the first
// alert went out without a live position and we now have one.
const repeatSOS = async (existing, user, coords) => {
  let incident = await claim({ _id: existing._id });
  if (!incident) {
    incident = await waitForDispatch(existing._id);
    const improves = coords && incident?.status === 'active' && incident.location?.source !== 'device';
    if (improves) incident = (await claim({ _id: existing._id })) || incident;
    if (!improves || incident.leaseUntil <= new Date()) return incident;
  }

  const resendAll = !incident.lastAlertAt
    || Date.now() - incident.lastAlertAt > RESEND_COOLDOWN_MS
    || (coords && incident.location?.source !== 'device');
  if (coords) incident.location = chooseLocation(user, coords);

  const list = incident.notifications.map((n) => n.toObject());
  const known = new Set(list.map((n) => n.phone));
  list.push(...toNotifications(user.trustedContacts?.filter((c) => !known.has(c.phone))));
  incident.set('notifications', resendAll ? list.map((n) => ({ ...n, status: 'pending', sid: null, delivery: null, bounces: 0 })) : list);
  incident.dispatchAttempts = 0;
  await incident.save().catch(logFailure('Saving a repeated SOS'));
  if (resendAll) await alertNearby(incident, user).catch(logFailure('Nearby alert'));
  return dispatch(incident, user);
};

// Emergencies that could not be stored. Kept in memory so duplicate presses do not
// resend and "I'm safe" still works.
const unsaved = new Map();

const sendWithoutDatabase = (user, incident) => {
  const key = String(user._id);
  const previous = unsaved.get(key);
  if (previous && Date.now() - previous.at < RESEND_COOLDOWN_MS) return previous.promise;
  const promise = dispatch(incident, user).then((sent) => {
    // Nobody reached: the next press must be allowed to try again straight away.
    if (!sent.notifications.some((n) => n.status === 'submitted')) unsaved.delete(key);
    return sent;
  });
  unsaved.set(key, { at: Date.now(), promise });
  return promise;
};

const triggerSOS = async (userId, coords) => {
  const user = await User.findById(userId).lean();
  if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found');

  if (coords) {
    User.updateOne({ _id: userId }, { location: coords, locationUpdatedAt: new Date() })
      .catch(logFailure('Saving the SOS location'));
  }

  const incident = buildIncident(user, { type: 'sos', location: chooseLocation(user, coords) });
  try {
    await incident.save();
  } catch (error) {
    const existing = isDuplicateKey(error)
      && await Incident.findOne({ user: userId, status: 'active' }).catch(() => null);
    if (existing) return { incident: await repeatSOS(existing, user, coords), repeated: true, saved: true };
    // Alerting people matters more than our records.
    logFailure('Saving the SOS')(error);
    incident.isNew = true;
    return { incident: await sendWithoutDatabase(user, incident), repeated: false, saved: false };
  }

  const nearby = alertNearby(incident, user).catch((error) => {
    logFailure('Nearby alert')(error);
    return 0;
  });
  await dispatch(incident, user);
  incident.nearbyAlerted = await nearby;
  if (incident.nearbyAlerted) {
    await Incident.updateOne({ _id: incident._id }, { nearbyAlerted: incident.nearbyAlerted })
      .catch(logFailure('Saving nearby count'));
  }
  realtime.emitToUser(userId, 'sos:confirmed', { sos: describe(incident) });
  return { incident, repeated: false, saved: true };
};

const notifyAll = async (contacts, send, userName) => {
  const results = await Promise.all(contacts.map((c) => send(c.phone, userName)));
  return { contactsTotal: results.length, contactsNotified: results.filter((r) => r.success).length };
};

// People who received, or may have received, the alert.
const informed = (incident) => incident.notifications.filter((n) => n.status !== 'failed' || n.retryable || n.reached);

// Marks an incident finished and tells the contacts. Exactly one caller wins.
const closeIncident = async (filter, status, userName) => {
  const incident = await Incident.findOneAndUpdate(
    { ...filter, status: 'active' },
    { $set: { status, endedAt: new Date(), nextDispatchAt: null } },
    { returnDocument: 'after' }
  );
  if (!incident) return null;
  // The journey that raised this incident, or one that came due while it was active.
  await Journey.updateOne({ open: true, $or: [{ _id: incident.journey }, { incident: incident._id }] },
    { $set: { open: false, status: status === 'safe' ? 'arrived' : 'cancelled', endedAt: new Date() } });
  const send = status === 'safe' ? sms.sendSafeAlert : sms.sendCancelledAlert;
  const result = await notifyAll(informed(incident), send, userName);
  realtime.emitToUser(incident.user, status === 'safe' ? 'sos:ended' : 'sos:cancelled', { sos: { active: false } });
  return result;
};

const endSOS = async (userId, secret, status) => {
  const incident = await Incident.findOne({ user: userId, status: 'active' }).select('+pinHash').lean();
  const memory = unsaved.get(String(userId));
  if (!incident && !memory) throw new ApiError(409, 'NO_ACTIVE_SOS', 'There is no active SOS');

  const journey = await Journey.findOne({ user: userId, open: true }).select('+pinHash').lean();
  await verifySecret(userId, secret, [incident?.pinHash, journey?.pinHash]);
  const { name } = await User.findById(userId).select('name').lean();
  unsaved.delete(String(userId));

  if (incident) {
    const result = await closeIncident({ _id: incident._id }, status, name);
    if (!result) throw new ApiError(409, 'NO_ACTIVE_SOS', 'This SOS has already ended');
    return result;
  }
  const send = status === 'safe' ? sms.sendSafeAlert : sms.sendCancelledAlert;
  return notifyAll(informed(await memory.promise), send, name);
};

const getStatus = async (userId) => {
  const incident = await Incident.findOne({ user: userId, status: 'active' }).lean();
  if (incident) return describe(incident);
  const memory = unsaved.get(String(userId));
  return describe(memory ? await memory.promise : null);
};

const getHistory = async (userId) => {
  const incidents = await Incident.find({ user: userId }).sort({ triggeredAt: -1 }).limit(50).lean();
  return incidents.map((i) => ({ id: i._id, status: i.status, endedAt: i.endedAt || null, ...describe(i) }));
};

// Scheduler entry point: sends whatever is due. Returns how many were handled.
const runDueDispatches = async (limit = 25) => {
  const claimed = [];
  while (claimed.length < limit) {
    const incident = await claim({ nextDispatchAt: { $ne: null, $lte: new Date() } });
    if (!incident) break;
    claimed.push(incident);
  }
  await Promise.all(claimed.map(async (incident) => {
    try {
      const user = await User.findById(incident.user).select('name').lean();
      if (!user) {
        await Incident.updateOne({ _id: incident._id },
          { $set: { status: 'cancelled', endedAt: new Date(), nextDispatchAt: null } });
        return;
      }
      await dispatch(incident, user, { automatic: true });
    } catch (error) {
      logFailure('Retrying an SOS')(error);
    }
  }));
  return claimed.length;
};

// Asks Twilio what became of the messages of one incident. A message the carrier
// dropped no longer counts as sent, and is tried once more while the SOS is active.
const checkDeliveries = async (incident) => {
  let open = 0;
  let resend = false;
  let changed = false;
  await Promise.all(incident.notifications.filter(awaitsDelivery).map(async (n) => {
    const result = await sms.getDeliveryStatus(n.sid);
    if (!result) {
      open += 1;
      return;
    }
    const again = !result.delivered && incident.status === 'active' && (n.bounces || 0) < MAX_BOUNCES;
    const set = result.delivered
      ? { 'notifications.$.delivery': 'delivered', 'notifications.$.reached': true }
      : {
        'notifications.$.delivery': 'undelivered',
        'notifications.$.status': 'failed',
        'notifications.$.errorCode': result.error,
        'notifications.$.retryable': again,
        'notifications.$.bounces': (n.bounces || 0) + 1
      };
    // The sid in the filter makes sure a newer message is never marked by mistake.
    const { modifiedCount } = await Incident.updateOne(
      { _id: incident._id, notifications: { $elemMatch: { _id: n._id, sid: n.sid, status: 'submitted' } } }, { $set: set }
    );
    if (modifiedCount) {
      changed = true;
      resend = resend || again;
    }
  }));

  const wait = DELIVERY_CHECK_MS[incident.deliveryChecks];
  await Incident.updateOne({ _id: incident._id, deliveryChecks: incident.deliveryChecks },
    { $set: { nextDeliveryCheckAt: open && wait ? new Date(Date.now() + wait) : null } });
  if (resend) await Incident.updateOne({ _id: incident._id, status: 'active' }, { $set: { nextDispatchAt: new Date() } });
  if (changed && incident.status === 'active') realtime.emitToUser(incident.user, 'sos:updated', {});
};

const runDueDeliveryChecks = async (limit = 25) => {
  const claimed = [];
  while (claimed.length < limit) {
    const now = new Date();
    const incident = await Incident.findOneAndUpdate(
      { nextDeliveryCheckAt: { $ne: null, $lte: now } },
      { $inc: { deliveryChecks: 1 }, $set: { nextDeliveryCheckAt: new Date(now.getTime() + LEASE_MS) } },
      { returnDocument: 'after' }
    ).lean();
    if (!incident) break;
    claimed.push(incident);
  }
  await Promise.all(claimed.map((incident) => checkDeliveries(incident).catch(logFailure('Checking SMS delivery'))));
  return claimed.length;
};

module.exports = {
  runDueDeliveryChecks,
  triggerSOS, endSOS, getStatus, getHistory, describe, runDueDispatches,
  buildIncident, chooseLocation, dispatch, closeIncident, notifyAll, isDuplicateKey,
  resetMemory: () => unsaved.clear()
};
