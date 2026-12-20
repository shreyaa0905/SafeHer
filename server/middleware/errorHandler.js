const ApiError = require('../utils/ApiError');
const { safeError } = require('../utils/log');

const DB_DOWN = /^(MongoNetwork|MongoServerSelection|MongooseServerSelection|MongoNotConnected|MongoTopologyClosed|MongoPoolCleared)/;
const isDbDown = (error) => DB_DOWN.test(error?.name || '') || /buffering timed out/.test(error?.message || '');

const notFound = (req, res, next) => next(new ApiError(404, 'NOT_FOUND', 'Not found'));

// Express recognises error handlers by their four arguments.
// eslint-disable-next-line no-unused-vars
const errorHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError) {
    return res.status(error.status).json({ message: error.message, code: error.code, ...error.extra });
  }
  if (error.type === 'entity.too.large') return res.status(413).json({ message: 'Request is too large', code: 'TOO_LARGE' });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON', code: 'INVALID_JSON' });
  if (isDbDown(error)) {
    console.error(`${req.method} ${req.baseUrl}${req.route?.path || ''} database unavailable: ${safeError(error)}`);
    return res.status(503).json({ message: 'Service temporarily unavailable. In an emergency call 112.', code: 'SERVICE_UNAVAILABLE' });
  }
  if (error.status >= 400 && error.status < 500) return res.status(error.status).json({ message: 'Invalid request', code: 'BAD_REQUEST' });
  console.error(`${req.method} ${req.baseUrl}${req.route?.path || ''} failed: ${safeError(error)}`);
  return res.status(500).json({ message: 'Something went wrong. Please try again.', code: 'INTERNAL_ERROR' });
};

module.exports = { notFound, errorHandler, isDbDown };
