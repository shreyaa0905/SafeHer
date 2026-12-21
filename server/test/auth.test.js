const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const t = require('./helpers');
const User = require('../models/User');

before(t.start);
after(t.stop);
beforeEach(t.reset);

const post = (path, body) => request(t.app).post(`/api${path}`).send(body);
const valid = { name: 'Asha Rao', email: 'Asha@Example.com', password: 'long-enough-1', phone: '98765 43210' };

test('registers, normalises email and phone, never returns the hash', async () => {
  const res = await post('/auth/register', valid);
  assert.equal(res.status, 201);
  assert.deepEqual([res.body.user.email, res.body.user.phone], ['asha@example.com', '+919876543210']);
  assert.doesNotMatch(JSON.stringify(res.body), /\$2[aby]\$/);
  assert.equal((await post('/auth/register', valid)).status, 409);
});

test('two simultaneous registrations create one account', async () => {
  const results = await Promise.all([post('/auth/register', valid), post('/auth/register', valid)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
});

test('rejects invalid registration data with 400', async () => {
  const invalid = [
    { password: 'short' }, { phone: '12345' }, { phone: '+91 12345 67890' }, { email: 'nope' }, { name: '' },
    { name: 'Win at http://evil.example' }, { email: { $ne: null } }, { password: 'x'.repeat(73) }, { name: undefined }
  ];
  for (const bad of invalid) {
    assert.equal((await post('/auth/register', { ...valid, ...bad })).status, 400, JSON.stringify(bad));
  }
});

test('login works with any email case; bad credentials look identical', async () => {
  await post('/auth/register', valid);
  assert.equal((await post('/auth/login', { email: 'ASHA@example.com', password: valid.password })).status, 200);
  const wrong = await post('/auth/login', { email: valid.email, password: 'wrong' });
  const unknown = await post('/auth/login', { email: 'nobody@example.com', password: 'wrong' });
  assert.equal(wrong.status, 401);
  assert.deepEqual([wrong.status, wrong.body], [unknown.status, unknown.body]);
});

test('login blocks operator injection and repeated guessing', async () => {
  assert.equal((await post('/auth/login', { email: { $gt: '' }, password: 'x' })).status, 400);
  assert.equal((await post('/auth/login', { email: valid.email, password: { $ne: 1 } })).status, 400);
  t.freshApp();
  for (let i = 0; i < 10; i += 1) {
    assert.equal((await post('/auth/login', { email: valid.email, password: 'x' })).status, 401);
  }
  assert.equal((await post('/auth/login', { email: valid.email, password: 'x' })).status, 429);
});

test('every protected route refuses requests without a valid token', async () => {
  const user = await t.newUser({ contacts: 0 });
  const secret = process.env.JWT_SECRET;
  const tokens = [
    undefined, 'garbage',
    jwt.sign({ userId: user.id, exp: 1 }, secret),
    jwt.sign({ userId: user.id }, 'other-secret'),
    jwt.sign({ userId: '0'.repeat(24) }, secret),
    jwt.sign({ userId: { $ne: null } }, secret),
    jwt.sign({ userId: user.id }, '', { algorithm: 'none' })
  ];
  const routes = [
    ['get', '/contacts'], ['post', '/contacts/add'], ['post', '/sos/trigger'], ['post', '/sos/cancel'], ['post', '/sos/imsafe'],
    ['get', '/sos/status'], ['get', '/sos/history'], ['get', '/danger/all'], ['post', '/danger/report'], ['post', '/journey/start'],
    ['post', '/journey/arrived'], ['post', '/journey/cancel'], ['get', '/journey/status'], ['get', '/settings'], ['put', '/settings/pin'],
    ['post', '/chat/message'], ['post', '/chat/findhelp'], ['post', '/fakecall/initiate'], ['put', '/auth/location']
  ];
  for (const [method, path] of routes) {
    for (const token of tokens) {
      const r = request(t.app)[method](`/api${path}`);
      if (token) r.set('Authorization', `Bearer ${token}`);
      const res = await r;
      assert.deepEqual([res.status, res.body.code], [401, 'SESSION_INVALID'], `${method} ${path}`);
    }
  }
});

test('tokens issued before this release (without a version) still work', async () => {
  const user = await t.newUser({ contacts: 0 });
  const old = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
  assert.equal((await request(t.app).get('/api/settings').set('Authorization', `Bearer ${old}`)).status, 200);
});

test('password reset is off by default and reveals nothing', async () => {
  const user = await t.newUser({ contacts: 0 });
  const known = await post('/auth/forgot-password', { email: user.email });
  const unknown = await post('/auth/forgot-password', { email: 'nobody@example.com' });
  assert.equal(known.status, 503);
  assert.deepEqual(known.body, unknown.body);
  const attempt = { email: user.email, code: '12345678', newPassword: 'attacker-pass' };
  assert.equal((await post('/auth/reset-password', attempt)).status, 503);
  // The original attack: a query operator instead of a token.
  assert.equal((await post('/auth/reset-password', { resetToken: { $ne: null }, newPassword: 'attacker-pass' })).status, 400);
  assert.equal((await post('/auth/login', { email: user.email, password: t.PASSWORD })).status, 200);
});

const enableReset = (c) => {
  process.env.PASSWORD_RESET_SMS_ENABLED = 'true';
  c.after(() => delete process.env.PASSWORD_RESET_SMS_ENABLED);
};

test('password reset by SMS, when enabled', async (c) => {
  enableReset(c);
  const user = await t.newUser({ contacts: 0 });
  const other = await t.newUser({ contacts: 0 });

  const known = await post('/auth/forgot-password', { email: user.email });
  const unknown = await post('/auth/forgot-password', { email: 'nobody@example.com' });
  assert.deepEqual([known.status, known.body], [unknown.status, unknown.body]);
  await t.until(() => t.sms.sent.length);
  assert.equal(t.sms.sent.length, 1);
  const code = t.sms.sent[0].body.match(/\d{8}/)[0];
  assert.ok(!JSON.stringify(known.body).includes(code));
  const stored = await User.findById(user.id).select('+resetCodeHash').lean();
  assert.ok(!JSON.stringify(stored).includes(code));

  const wrong = code === '00000000' ? '11111111' : '00000000';
  const reset = (value, email = user.email) => post('/auth/reset-password', { email, code: value, newPassword: 'brand-new-pass' });
  assert.equal((await reset(code, other.email)).status, 400, 'a code only works for its own account');
  assert.equal((await reset(wrong)).status, 400);
  assert.equal((await reset(code)).status, 200);
  assert.equal((await reset(code)).status, 400, 'single use');
  assert.equal((await user.get('/settings')).status, 401, 'old sessions end');
  assert.equal((await post('/auth/login', { email: user.email, password: t.PASSWORD })).status, 401);
  assert.equal((await post('/auth/login', { email: user.email, password: 'brand-new-pass' })).status, 200);
});

test('reset codes stop working after five wrong guesses and after expiry', async (c) => {
  enableReset(c);
  const user = await t.newUser({ contacts: 0 });
  await post('/auth/forgot-password', { email: user.email });
  const { body } = await t.until(() => t.sms.sent[0]);
  const code = body.match(/\d{8}/)[0];
  const wrong = code === '00000000' ? '11111111' : '00000000';
  const reset = (value) => {
    t.freshApp(); // the per-address rate limit is not what this test is about
    return post('/auth/reset-password', { email: user.email, code: value, newPassword: 'brand-new-pass' });
  };
  for (let i = 0; i < 5; i += 1) assert.equal((await reset(wrong)).status, 400);
  assert.equal((await reset(code)).status, 400);
  await User.updateOne({ _id: user.id }, { resetCodeAttempts: 0, resetCodeExpires: new Date(Date.now() - 1) });
  assert.equal((await reset(code)).status, 400);
});

test('contacts: validated, unique, limited and private to their owner', async () => {
  const a = await t.newUser();
  const b = await t.newUser({ contacts: 0 });
  const [contact] = (await a.get('/contacts')).body.contacts;
  assert.equal((await b.del(`/contacts/${contact._id}`)).status, 404);
  assert.equal((await b.get('/contacts')).body.contacts.length, 0);
  assert.equal((await a.del('/contacts/not-an-id')).status, 400);
  assert.equal((await a.post('/contacts/add', { name: 'Again', phone: contact.phone })).status, 409);
  assert.equal((await a.post('/contacts/add', { name: 'Bad', phone: 'abc' })).status, 400);
  const adds = await Promise.all(Array.from({ length: 14 }, (_, i) => b.post('/contacts/add', { name: 'Friend', phone: `+9198765100${10 + i}` })));
  assert.equal(adds.filter((r) => r.status === 201).length, 10);
  assert.equal((await a.del(`/contacts/${contact._id}`)).status, 200);
  assert.equal((await a.get('/contacts')).body.contacts.length, 1);
});

test('settings: PIN needs the password, alertNearby must be boolean', async () => {
  const user = await t.newUser({ contacts: 0 });
  // The PIN typed into the password box is the usual mistake: the message must say so
  const wrong = await user.put('/settings/pin', { pin: '1234', password: '1234' });
  assert.equal(wrong.status, 403);
  assert.match(wrong.body.message, /login password.*not the new PIN/);
  assert.equal((await user.get('/settings')).body.settings.hasSafetyPin, false);
  assert.equal((await user.put('/settings/pin', { pin: 'abcd', password: t.PASSWORD })).status, 400);
  assert.equal((await user.put('/settings/pin', { pin: '1234', password: t.PASSWORD })).status, 200);
  const res = await user.get('/settings');
  assert.equal(res.body.settings.hasSafetyPin, true);
  assert.doesNotMatch(JSON.stringify(res.body), /\$2|password|Hash/);
  assert.equal((await user.put('/settings/alertnearby', { alertNearby: 'yes' })).status, 400);
  assert.equal((await user.put('/settings/alertnearby', { alertNearby: true })).body.alertNearby, true);
});
