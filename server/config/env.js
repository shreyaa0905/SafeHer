// Single place where environment variables are read and checked.
const list = (value) => (value || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

const DEFAULT_ORIGINS = {
  production: ['https://safeher-safety.vercel.app'],
  development: ['http://localhost:3000']
};

const isProduction = () => process.env.NODE_ENV === 'production';

const allowedOrigins = () => {
  const configured = list(process.env.CORS_ORIGINS).filter((origin) => origin !== '*');
  if (configured.length) return configured;
  return isProduction() ? DEFAULT_ORIGINS.production : DEFAULT_ORIGINS.development;
};

// How many reverse proxies sit in front of the app. Needed so rate limiting sees
// the real client address on Render, and must stay 0 when there is no proxy.
const trustProxy = () => {
  const hops = Number(process.env.TRUST_PROXY);
  if (Number.isInteger(hops) && hops >= 0 && process.env.TRUST_PROXY !== '') return hops;
  return isProduction() ? 1 : 0;
};

// Returns names only, never values.
const checkEnv = () => {
  const fatal = ['MONGO_URI', 'JWT_SECRET'].filter((name) => !process.env[name]);
  const warnings = [];
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
    warnings.push('JWT_SECRET is shorter than 32 characters');
  }
  const twilio = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER'].filter((n) => !process.env[n]);
  if (twilio.length) warnings.push(`SMS alerts are DISABLED, missing: ${twilio.join(', ')}`);
  if (!process.env.GEMINI_API_KEY) warnings.push('AI chat is disabled, missing: GEMINI_API_KEY');
  return { fatal, warnings };
};

module.exports = { isProduction, allowedOrigins, trustProxy, checkEnv };
