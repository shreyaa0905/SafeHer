// The only way the kb scripts reach a database. They read DEV_MONGO_URI, never
// MONGO_URI, and refuse unless the database name ends in _dev
// (docs/SAFEHER_2_PLAN.md, section 10). Never prints the URI.
const mongoose = require('mongoose');

// Database name from the path of a mongodb:// or mongodb+srv:// URI, or '' if none.
const databaseName = (uri) => {
  const match = /^mongodb(?:\+srv)?:\/\/[^/?#]+\/([^?#]*)/.exec(String(uri || ''));
  try { return match ? decodeURIComponent(match[1]) : ''; } catch { return ''; }
};

// Pure check, so it can be tested without a database.
const checkDevTarget = (env = process.env) => {
  const uri = env.DEV_MONGO_URI;
  if (!uri) return { ok: false, reason: 'DEV_MONGO_URI is not set. The knowledge-base scripts only ever use the development database.' };
  const name = databaseName(uri);
  if (!name) return { ok: false, reason: 'DEV_MONGO_URI has no database name. Add /safeher_dev before the "?" in the connection string.' };
  if (!/_dev$/.test(name)) return { ok: false, reason: `Refusing: the database name in DEV_MONGO_URI must end in _dev (it is "${name}").` };
  if (env.NODE_ENV === 'production' && env.MONGO_URI && env.MONGO_URI === uri) {
    return { ok: false, reason: 'Refusing: DEV_MONGO_URI equals MONGO_URI while NODE_ENV=production.' };
  }
  return { ok: true, uri, name };
};

const connectDev = async () => {
  const target = checkDevTarget();
  if (!target.ok) throw new Error(target.reason);
  const conn = await mongoose.createConnection(target.uri, { serverSelectionTimeoutMS: 15000 }).asPromise();
  // check again on the live connection, in case the URI was parsed differently
  if (conn.db.databaseName !== target.name || !/_dev$/.test(conn.db.databaseName)) {
    await conn.close();
    throw new Error('Refusing: the connected database is not a _dev database.');
  }
  return conn;
};

// Connection errors can contain the URI: print only the error type and a cleaned message.
const describeError = (error) => `${error.name}: ${String(error.message).replace(/mongodb(\+srv)?:\/\/\S+/g, '[uri]').slice(0, 300)}`;

module.exports = { databaseName, checkDevTarget, connectDev, describeError };
