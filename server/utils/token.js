const jwt = require('jsonwebtoken');

const signToken = (user) => jwt.sign(
  { userId: user._id, tv: user.tokenVersion || 0 },
  process.env.JWT_SECRET,
  { expiresIn: '7d', algorithm: 'HS256' }
);

const verifyToken = (token) => {
  const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  if (typeof decoded.userId !== 'string' || !/^[a-f\d]{24}$/i.test(decoded.userId)) throw new Error('bad token');
  return decoded;
};

module.exports = { signToken, verifyToken };
