const mongoose = require('mongoose');
const { safeError } = require('../utils/log');

const isReady = () => mongoose.connection.readyState === 1;
const STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];
const state = () => STATES[mongoose.connection.readyState] || 'unknown';

// Fail queries quickly during an outage, so an SOS request gets a clear error
// (and the phone can show its offline fallback) instead of hanging.
const OPTIONS = { serverSelectionTimeoutMS: 8000, socketTimeoutMS: 20000 };
mongoose.set('bufferTimeoutMS', 5000);

// Keeps trying the first connection. After that the driver reconnects by itself.
const connectWithRetry = async (uri, { delays = [1000, 2000, 5000, 10000, 30000], shouldStop = () => false } = {}) => {
  for (let attempt = 0; !shouldStop(); attempt += 1) {
    try {
      await mongoose.connect(uri, OPTIONS);
      console.log('MongoDB connected');
      return true;
    } catch (error) {
      const wait = delays[Math.min(attempt, delays.length - 1)];
      console.error(`MongoDB connection attempt ${attempt + 1} failed (${safeError(error)}). Retrying in ${wait / 1000}s.`);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return false;
};

module.exports = { connectWithRetry, isReady, state };
