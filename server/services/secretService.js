const bcrypt = require('bcryptjs');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');

const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;

// Checks a safety PIN, a journey PIN or the account password. The attempt is counted
// BEFORE comparing, so many parallel guesses cannot slip past the limit.
// While locked nobody can call off an alert, which is the safe way to fail.
const verifySecret = async (userId, secret, extraHashes = [], { passwordOnly = false } = {}) => {
  const now = new Date();
  const lockUntil = new Date(now.getTime() + LOCK_MS);
  await User.updateOne({ _id: userId, secretLockedUntil: { $lte: now, $ne: null } },
    { $set: { secretFailures: 0, secretLockedUntil: null } });
  const user = await User.findOneAndUpdate(
    { _id: userId, secretFailures: { $not: { $gte: MAX_FAILURES } } },
    { $inc: { secretFailures: 1 } },
    { returnDocument: 'after' }
  ).select('+password +safetyPinHash +secretFailures').lean();

  if (!user) {
    await User.updateOne({ _id: userId, secretLockedUntil: null }, { $set: { secretLockedUntil: lockUntil } });
    throw new ApiError(429, 'PIN_LOCKED', 'Too many incorrect attempts. Please wait 15 minutes. In an emergency call 112.');
  }

  const hashes = passwordOnly ? [user.password] : [user.safetyPinHash, ...extraHashes, user.password];
  for (const hash of hashes.filter(Boolean)) {
    if (await bcrypt.compare(secret, hash)) {
      await User.updateOne({ _id: userId }, { $set: { secretFailures: 0, secretLockedUntil: null } });
      return;
    }
  }
  if (user.secretFailures >= MAX_FAILURES) {
    await User.updateOne({ _id: userId }, { $set: { secretLockedUntil: lockUntil } });
  }
  throw new ApiError(403, 'INVALID_PIN', passwordOnly ? 'Incorrect login password. Enter the password you sign in with, not the new PIN.' : 'Incorrect PIN or password');
};

module.exports = { verifySecret, MAX_FAILURES };
