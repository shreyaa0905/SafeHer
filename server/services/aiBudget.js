const AiUsage = require('../models/AiUsage');
const ApiError = require('../utils/ApiError');
const { safeError } = require('../utils/log');

// A daily limit on Gemini requests for the whole app, stored in MongoDB.
// Off unless AI_DAILY_BUDGET is a positive whole number.

const REFUSAL = 'The AI assistant has reached its daily limit. It will be back tomorrow. '
  + 'In an emergency call 112 (women helpline 1091) or use the SOS button.';

const limit = () => {
  const value = Number(process.env.AI_DAILY_BUDGET);
  return Number.isInteger(value) && value > 0 ? value : null;
};

// The day changes at midnight India time, when users expect it to.
const today = (now = new Date()) => new Date(now.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

const isDuplicateKey = (error) => error?.code === 11000;

// Counts one request, or throws 429 when the day's budget is used up. The check and
// the increase are one atomic update: when the counter is full, the filter matches
// nothing, the upsert tries to insert a second document for the same day, and the
// unique index refuses it. So parallel requests can never go over the limit.
const take = async (key = 'global') => {
  const max = limit();
  if (!max) return;
  const day = today();
  try {
    await AiUsage.updateOne(
      { day, key, count: { $lt: max } },
      { $inc: { count: 1 }, $setOnInsert: { createdAt: new Date() } },
      { upsert: true }
    );
  } catch (error) {
    if (isDuplicateKey(error)) throw new ApiError(429, 'AI_BUDGET_EXCEEDED', REFUSAL);
    // A broken counter must not take the assistant down with it
    console.error(`AI budget check failed: ${safeError(error)}`);
  }
};

const usage = async (key = 'global') => {
  const doc = await AiUsage.findOne({ day: today(), key }).lean();
  return { day: today(), used: doc?.count || 0, limit: limit() };
};

module.exports = { take, usage, today, REFUSAL };
