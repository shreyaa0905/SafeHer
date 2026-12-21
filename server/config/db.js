const mongoose = require('mongoose');
const { safeError } = require('../utils/log');

const isReady = () => mongoose.connection.readyState === 1;
const STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];
const state = () => STATES[mongoose.connection.readyState] || 'unknown';

// Fail queries quickly during an outage, so an SOS request gets a clear error
// (and the phone can show its offline fallback) instead of hanging.
const OPTIONS = { serverSelectionTimeoutMS: 8000, socketTimeoutMS: 20000 };
mongoose.set('bufferTimeoutMS', 5000);

// Turns common connection errors into something a person can act on.
const explain = (error) => {
  const text = `${error?.code || ''} ${error?.message || ''}`;
  if (/querySrv|ENOTFOUND|ENODATA/.test(text)) {
    return 'The database hostname does not exist. The Atlas cluster is probably paused or deleted, or MONGO_URI is out of date.';
  }
  if (/auth/i.test(text) || [18, 8000].includes(error?.code)) return 'The database rejected the username or password in MONGO_URI.';
  if (/Invalid (scheme|connection string)|URI/i.test(text)) return 'MONGO_URI is not a valid MongoDB connection string.';
  if (/whitelist|ServerSelection|timed out|ECONNREFUSED/i.test(`${error?.name} ${text}`)) {
    return 'The database did not answer. Check that the cluster is running and that its IP access list allows this server.';
  }
  return 'Unexpected connection problem.';
};

// Keeps trying the first connection. After that the driver reconnects by itself.
const connectWithRetry = async (uri, { delays = [1000, 2000, 5000, 10000, 30000], shouldStop = () => false } = {}) => {
  for (let attempt = 0; !shouldStop(); attempt += 1) {
    try {
      await mongoose.connect(uri, OPTIONS);
      console.log('MongoDB connected');
      return true;
    } catch (error) {
      const wait = delays[Math.min(attempt, delays.length - 1)];
      console.error(`MongoDB connection attempt ${attempt + 1} failed. ${explain(error)} Retrying in ${wait / 1000}s. [${safeError(error)}]`);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return false;
};

// Mongoose builds indexes when the app loads and gives up if the database is not there
// within seconds. The "one active SOS per user" rule depends on them, so ask again.
const ensureIndexes = async (models, { delays = [2000, 10000, 30000], shouldStop = () => false } = {}) => {
  let left = models;
  for (let attempt = 0; left.length && !shouldStop(); attempt += 1) {
    const results = await Promise.allSettled(left.map((model) => model.createIndexes()));
    left = left.filter((model, i) => {
      if (results[i].status === 'fulfilled') return false;
      console.error(`Index setup for ${model.modelName} failed: ${safeError(results[i].reason)}`);
      return true;
    });
    if (!left.length || attempt >= delays.length) break;
    await new Promise((resolve) => setTimeout(resolve, delays[attempt]).unref());
  }
  return left.length === 0;
};

module.exports = { explain, ensureIndexes, connectWithRetry, isReady, state };
