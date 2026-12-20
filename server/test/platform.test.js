const { test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const request = require('supertest');
const { io: connect } = require('socket.io-client');
const jwt = require('jsonwebtoken');
const t = require('./helpers');
const User = require('../models/User');
const env = require('../config/env');
const { normalizePhone } = require('../utils/phone');
const { boundingBoxFilter } = require('../utils/location');
const { safeError } = require('../utils/log');

before(t.start);
after(t.stop);
beforeEach(t.reset);

const open = (token) => new Promise((resolve) => {
  const socket = connect(t.url, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
  socket.on('connect', () => resolve({ socket }));
  socket.on('connect_error', (error) => {
    socket.close();
    resolve({ error });
  });
});

test('sockets need a valid token', async () => {
  const user = await t.newUser({ contacts: 0 });
  const expired = jwt.sign({ userId: user.id, exp: 1 }, process.env.JWT_SECRET);
  for (const token of [undefined, '', 'junk', expired, { $ne: 1 }]) {
    assert.equal((await open(token)).error?.data.code, 'SESSION_INVALID');
  }
  const { socket } = await open(user.token);
  assert.ok(socket.connected);
  socket.close();
});

test('malformed events, joining and spoofing have no effect', async () => {
  const victim = await t.newUser();
  const attacker = await t.newUser();
  const v = (await open(victim.token)).socket;
  const a = (await open(attacker.token)).socket;
  const seen = { v: [], a: [] };
  v.onAny((e) => seen.v.push(e));
  a.onAny((e) => seen.a.push(e));
  const payloads = [undefined, {}, null, 5, { contactIds: [victim.id], userId: victim.id }, victim.id, `user:${victim.id}`];
  for (const event of ['sos:start', 'location:update', 'sos:stop', 'join']) {
    for (const data of payloads) a.emit(event, data);
  }
  await victim.post('/sos/trigger', t.DELHI);
  await t.until(() => seen.v.includes('sos:confirmed'));
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(seen, { v: ['sos:confirmed'], a: [] });
  assert.equal((await request(t.url).get('/health')).status, 200);
  v.close();
  a.close();
});

test('nearby alert: opt-in, only close online users, approximate position, no identity', async () => {
  const [victim, near, far, offline] = [await t.newUser(), await t.newUser(), await t.newUser(), await t.newUser()];
  await near.put('/auth/location', { latitude: 28.62, longitude: 77.21 });
  await offline.put('/auth/location', { latitude: 28.62, longitude: 77.21 });
  await far.put('/auth/location', { latitude: 19.07, longitude: 72.87 });
  const sockets = [(await open(near.token)).socket, (await open(far.token)).socket];
  const got = [[], []];
  sockets.forEach((s, i) => s.on('sos:nearby', (data) => got[i].push(data)));

  assert.equal((await victim.post('/sos/trigger', t.DELHI)).body.sos.nearbyAlerted, 0);
  await victim.post('/sos/cancel', { secret: t.PASSWORD });
  await victim.put('/settings/alertnearby', { alertNearby: true });
  assert.equal((await victim.post('/sos/trigger', t.DELHI)).body.sos.nearbyAlerted, 1);
  await t.until(() => got[0].length === 1);
  assert.deepEqual(got[0][0].location, { latitude: 28.614, longitude: 77.209 });
  assert.ok(!JSON.stringify(got[0][0]).includes(victim.id));
  assert.equal(got[1].length, 0);
  sockets.forEach((s) => s.close());
});

test('CORS allows only configured origins, including preflight with Authorization', async () => {
  const preflight = (origin) => request(t.app).options('/api/settings/alertnearby').set({
    Origin: origin,
    'Access-Control-Request-Method': 'PUT',
    'Access-Control-Request-Headers': 'authorization,content-type'
  });
  const ok = await preflight('http://localhost:3000');
  assert.equal(ok.status, 204);
  assert.equal(ok.headers['access-control-allow-origin'], 'http://localhost:3000');
  assert.match(ok.headers['access-control-allow-headers'], /Authorization/i);
  assert.match(ok.headers['access-control-allow-methods'], /PUT.*DELETE/);
  for (const bad of ['https://evil.example', 'http://localhost:3000.evil.example', 'null']) {
    const allowed = (await preflight(bad)).headers['access-control-allow-origin'];
    assert.notEqual(allowed, bad);
    assert.notEqual(allowed, '*');
  }
});

test('production and development origins are separate and * is ignored', (c) => {
  const saved = { NODE_ENV: process.env.NODE_ENV, CORS_ORIGINS: process.env.CORS_ORIGINS };
  c.after(() => Object.assign(process.env, saved));
  delete process.env.CORS_ORIGINS;
  process.env.NODE_ENV = 'production';
  assert.deepEqual(env.allowedOrigins(), ['https://safeher-safety.vercel.app']);
  process.env.NODE_ENV = 'development';
  assert.deepEqual(env.allowedOrigins(), ['http://localhost:3000']);
  process.env.CORS_ORIGINS = '*, https://a.example/';
  assert.deepEqual(env.allowedOrigins(), ['https://a.example']);
});

test('security headers, health, JSON errors and 404', async () => {
  const health = await request(t.app).get('/health');
  assert.deepEqual([health.status, health.body.database], [200, 'connected']);
  assert.equal(health.headers['x-content-type-options'], 'nosniff');
  assert.equal(health.headers['x-powered-by'], undefined);
  const broken = await request(t.app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"a":');
  assert.deepEqual([broken.status, broken.body.code], [400, 'INVALID_JSON']);
  assert.equal((await request(t.app).get('/api/nope')).body.code, 'NOT_FOUND');
});

test('unexpected errors are generic for the client', async (c) => {
  const user = await t.newUser({ contacts: 0 });
  const broken = mock.method(User, 'updateOne', () => { throw new Error('secret detail'); });
  c.after(() => broken.mock.restore());
  const res = await user.put('/settings/alertnearby', { alertNearby: true });
  assert.equal(res.status, 500);
  assert.doesNotMatch(JSON.stringify(res.body), /secret|stack/);
});

test('helpers: phone formats, antimeridian boxes, log redaction', () => {
  for (const ok of ['9876543210', '09876543210', '+91 98765-43210', '919876543210', '0091 9876543210']) {
    assert.equal(normalizePhone(ok), '+919876543210');
  }
  assert.equal(normalizePhone('+1 (415) 555-2671'), '+14155552671');
  for (const bad of ['', '123', '+915555555555', 'abc', null, {}]) assert.equal(normalizePhone(bad), null);
  assert.equal(boundingBoxFilter({ latitude: 0, longitude: 179.99 }, 5)['location.longitude'], undefined);
  assert.doesNotMatch(safeError(new Error('mongodb+srv://u:p@h/x ?key=abc +919876543210')), /u:p|abc|98765/);
});

// cwd is a folder without .env, so the real configuration is never loaded.
const boot = (vars) => {
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    cwd: os.tmpdir(),
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...vars }
  });
  child.output = '';
  child.stdout.on('data', (d) => { child.output += d; });
  child.stderr.on('data', (d) => { child.output += d; });
  child.done = new Promise((r) => { child.on('exit', r); });
  return child;
};

test('real start-up: refuses to run without secrets, naming only the variables', async () => {
  const child = boot({ PORT: '0' });
  assert.equal(await child.done, 1);
  assert.match(child.output, /MONGO_URI, JWT_SECRET/);
});

test('real start-up: stays up and explains itself while the database is unreachable', async (c) => {
  const port = 20000 + (process.pid % 10000);
  const child = boot({
    PORT: String(port), JWT_SECRET: 'x'.repeat(40),
    MONGO_URI: 'mongodb://someone:hunter2@127.0.0.1:1/x'
  });
  c.after(() => child.kill());
  const base = `http://127.0.0.1:${port}`;
  await t.until(() => /Server running on port/.test(child.output), 15000);
  const health = await request(base).get('/health');
  assert.deepEqual([health.status, health.body.status], [200, 'degraded']);
  assert.equal((await request(base).get('/health/ready')).status, 503);
  const res = await request(base).post('/api/sos/trigger');
  assert.deepEqual([res.status, res.body.code], [503, 'SERVICE_UNAVAILABLE']);
  await t.until(() => /attempt 1 failed/.test(child.output), 15000);
  assert.doesNotMatch(child.output, /hunter2/);
});

test('real start-up: becomes ready with a database', async (c) => {
  const port = 30001 + (process.pid % 10000);
  const child = boot({ PORT: String(port), MONGO_URI: t.mongod.getUri('boot'), JWT_SECRET: 'x'.repeat(40) });
  c.after(() => child.kill());
  await t.until(() => /Server running/.test(child.output), 15000);
  const ready = await t.until(async () => {
    const r = await request(`http://127.0.0.1:${port}`).get('/health/ready');
    return r.status === 200 && r;
  }, 15000);
  assert.deepEqual([ready.body.scheduler, ready.body.sms], ['ok', 'missing']);
});
