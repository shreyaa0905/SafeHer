const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const MINUTE = 60 * 1000;
const ip = (req) => ipKeyGenerator(req.ip || 'unknown');
const user = (req) => `user:${req.userId}`;
const emailOf = (req) => (typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '');

const limiter = (windowMs, limit, keyGenerator, message, options = {}) => rateLimit({
  windowMs, limit, keyGenerator, standardHeaders: 'draft-7', legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ message, code: 'RATE_LIMITED' }),
  ...options
});

// A factory, so every app instance (and every test) gets its own counters.
const createRateLimits = () => {
  const tooMany = 'Too many attempts. Please try again later. In an emergency call 112.';
  const failures = { skipSuccessfulRequests: true };
  return {
    // Tight per account+address, looser per address (many people can share one).
    login: [
      limiter(15 * MINUTE, 10, (req) => `${ip(req)}|${emailOf(req)}`, tooMany, failures),
      limiter(15 * MINUTE, 100, ip, tooMany, failures)
    ],
    register: limiter(60 * MINUTE, 20, ip, tooMany),
    reset: [
      limiter(60 * MINUTE, 5, (req) => `${ip(req)}|${emailOf(req)}`, tooMany),
      limiter(60 * MINUTE, 30, ip, tooMany)
    ],
    // Very high on purpose: a real emergency must get through, and duplicate presses
    // are absorbed by the active incident. This only stops SMS abuse.
    sos: limiter(60 * MINUTE, 40, user, 'Too many SOS requests. Call 112 now if you are in danger.'),
    chat: [
      limiter(MINUTE, 15, user, 'You are sending messages too quickly. In an emergency call 112.'),
      limiter(24 * 60 * MINUTE, 200, user, 'Daily AI message limit reached. In an emergency call 112.')
    ],
    places: limiter(MINUTE, 10, user, 'Too many searches. In an emergency call 112.'),
    reports: limiter(60 * MINUTE, 15, user, 'You have submitted too many reports. Please try again later.'),
    contacts: limiter(60 * MINUTE, 30, user, 'Too many contact changes. Please try again later.'),
    journeys: limiter(60 * MINUTE, 20, user, 'Too many journeys started. Please try again later.'),
    general: limiter(MINUTE, 120, user, 'Too many requests. Please slow down.')
  };
};

module.exports = createRateLimits;
