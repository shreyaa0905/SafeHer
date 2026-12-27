// Shared test setup. Twilio and Gemini are replaced before the app loads, outgoing
// HTTP is blocked, .env is never read, and the database is a throwaway local mongod.
const http = require('http');

Object.assign(process.env, {
  NODE_ENV: 'test',
  JWT_SECRET: 'test-secret-test-secret-test-secret-1234',
  TWILIO_ACCOUNT_SID: 'ACtest',
  TWILIO_AUTH_TOKEN: 'test',
  TWILIO_PHONE_NUMBER: '+15005550006',
  GEMINI_API_KEY: 'test',
  CORS_ORIGINS: 'http://localhost:3000'
});
delete process.env.MONGO_URI;
delete process.env.PASSWORD_RESET_SMS_ENABLED;

const stub = (name, exports) => {
  const id = require.resolve(name);
  require.cache[id] = { id, filename: id, loaded: true, exports };
};

const sms = { sent: [], fail: () => null, delay: 0, delivery: () => ({ status: 'sent' }) };
stub('twilio', () => ({
  messages: Object.assign((sid) => ({ fetch: async () => sms.delivery(sid) }), {
    create: async (message) => {
      if (sms.delay) await new Promise((r) => setTimeout(r, sms.delay));
      const error = sms.fail(message);
      if (error) throw Object.assign(new Error('twilio error'), error);
      sms.sent.push(message);
      return { sid: `SM${sms.sent.length}` };
    }
  })
}));

const ai = { calls: [], reply: () => 'Stay calm.', embedCalls: [], embed: null };
// Default fake embedding: one vector of the requested size per text.
const fakeEmbed = (texts, config) => texts.map(() => Array(config.outputDimensionality || 768).fill(0.1));
// Same shape as before for the tests: the earlier turns, the new message and the model.
stub('@google/genai', {
  GoogleGenAI: class {
    constructor(options) {
      ai.options = options;
      this.models = {
        generateContent: async ({ model, contents, config }) => {
          const history = contents.slice(0, -1);
          const message = contents.at(-1).parts[0].text;
          ai.calls.push({ message, history, model, config });
          return { text: await ai.reply(message, model) };
        },
        embedContent: async ({ model, contents, config }) => {
          ai.embedCalls.push({ model, contents, config });
          const vectors = await (ai.embed || fakeEmbed)(contents, config);
          return { embeddings: vectors.map((values) => ({ values })) };
        }
      };
    }
  }
});

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const createApp = require('../app');
const createSocketServer = require('../socket');
const sos = require('../services/sosService');

const ctx = { sms, ai, mongoose, PASSWORD: 'correct-horse-1', DELHI: { latitude: 28.6139, longitude: 77.209 } };
const originalError = console.error;

ctx.start = async () => {
  ctx.logs = [];
  console.error = (...args) => ctx.logs.push(args.join(' '));
  ctx.mongod = await MongoMemoryServer.create();
  global.fetch = async () => { throw new Error('network is blocked in tests'); };
  await mongoose.connect(ctx.mongod.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  ctx.server = http.createServer(createApp());
  ctx.io = createSocketServer(ctx.server);
  await new Promise((r) => ctx.server.listen(0, '127.0.0.1', r));
  ctx.url = `http://127.0.0.1:${ctx.server.address().port}`;
};

ctx.stop = async () => {
  await ctx.io.close();
  await mongoose.disconnect();
  await ctx.mongod.stop();
  console.error = originalError;
};

// New app instance: clean rate limit counters.
ctx.freshApp = () => {
  ctx.app = createApp();
  return ctx.app;
};

ctx.reset = async () => {
  await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
  Object.assign(sms, { sent: [], fail: () => null, delay: 0, delivery: () => ({ status: 'sent' }) });
  Object.assign(ai, { calls: [], reply: () => 'Stay calm.', embedCalls: [], embed: null });
  sos.resetMemory();
  ctx.freshApp();
};

let counter = 0;
ctx.newUser = async ({ contacts = 2 } = {}) => {
  counter += 1;
  const email = `user${counter}@example.com`;
  const res = await request(ctx.app).post('/api/auth/register')
    .send({ name: 'Asha Rao', email, password: ctx.PASSWORD, phone: '+919876500000' });
  if (res.status !== 201) throw new Error(`register failed ${res.status} ${JSON.stringify(res.body)}`);
  const call = (method) => (path, body) => {
    const r = request(ctx.app)[method](`/api${path}`).set('Authorization', `Bearer ${res.body.token}`);
    return body === undefined ? r : r.send(body);
  };
  const user = {
    id: res.body.user.id, token: res.body.token, email,
    get: call('get'), post: call('post'), put: call('put'), del: call('delete')
  };
  for (let i = 0; i < contacts; i += 1) {
    const added = await user.post('/contacts/add', { name: `Contact ${'AB'[i]}`, phone: `+9198765000${10 + i}` });
    if (added.status !== 201) throw new Error('adding a contact failed');
  }
  return user;
};

ctx.until = async (check, ms = 3000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('condition not reached');
};

module.exports = ctx;
