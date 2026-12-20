const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { verifyToken } = require('../utils/token');

const invalid = (message) => new ApiError(401, 'SESSION_INVALID', message);

// Resolves a token to a user id, or throws 401. Used by both REST and Socket.io.
const authenticateToken = async (token) => {
  if (!token || typeof token !== 'string') throw invalid('Please sign in');
  let decoded;
  try {
    decoded = verifyToken(token);
  } catch {
    throw invalid('Your session has expired. Please sign in again.');
  }
  const user = await User.findById(decoded.userId).select('tokenVersion').lean();
  // Raising tokenVersion (after a password reset) ends every older session.
  if (!user || (user.tokenVersion || 0) !== (decoded.tv || 0)) {
    throw invalid('Your session has expired. Please sign in again.');
  }
  return { userId: String(decoded.userId), expiresAt: decoded.exp * 1000 };
};

const protect = async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  const { userId } = await authenticateToken(scheme === 'Bearer' ? token : null);
  req.userId = userId;
  next();
};

module.exports = protect;
module.exports.authenticateToken = authenticateToken;
