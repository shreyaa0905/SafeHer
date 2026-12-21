const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const t = require('./helpers');
const User = require('../models/User');
const Incident = require('../models/Incident');
const sos = require('../services/sosService');
const db = require('../config/db');

before(t.start);
after(t.stop);
beforeEach(t.reset);

const check = async () => {
  await Incident.updateMany({ nextDeliveryCheckAt: { $ne: null } }, { nextDeliveryCheckAt: new Date(0) });
  return sos.runDueDeliveryChecks();
};
const summary = async (user) => (await user.get('/sos/status')).body.sos;

test('delivery is confirmed only when the carrier says so', async () => {
  const user = await t.newUser();
  assert.equal((await user.post('/sos/trigger', t.DELHI)).body.sos.contactsDelivered, 0);
  assert.equal(await sos.runDueDeliveryChecks(), 0, 'not checked immediately');
  t.sms.delivery = (sid) => ({ status: sid === 'SM1' ? 'delivered' : 'sent' });
  await check();
  const now = await summary(user);
  assert.deepEqual([now.contactsAlerted, now.contactsDelivered], [2, 1]);
  for (let i = 0; i < 5; i += 1) await check();
  assert.equal((await Incident.findOne()).nextDeliveryCheckAt, null, 'stops asking after a few tries');
  assert.equal(t.sms.sent.length, 2, 'an unknown result is never a reason to send again');
});

test('an undelivered alert is sent once more, then reported as failed', async () => {
  const user = await t.newUser();
  await user.post('/sos/trigger', t.DELHI);
  const bad = t.sms.sent[0].to;
  t.sms.delivery = (sid) => (t.sms.sent[Number(sid.slice(2)) - 1].to === bad
    ? { status: 'undelivered', errorCode: 30007 } : { status: 'delivered' });
  await check();
  assert.equal((await summary(user)).contactsFailed, 1);
  await sos.runDueDispatches();
  assert.deepEqual(t.sms.sent.slice(2).map((m) => m.to), [bad]);
  await check();
  await sos.runDueDispatches();
  assert.equal(t.sms.sent.length, 3, 'no endless resending');
  const now = await summary(user);
  assert.deepEqual([now.contactsAlerted, now.contactsDelivered, now.contactsFailed], [1, 1, 1]);
  // Only the person who got the alert is told it is over.
  t.sms.sent.length = 0;
  await user.post('/sos/imsafe', { secret: t.PASSWORD });
  assert.equal(t.sms.sent.length, 1);
  assert.notEqual(t.sms.sent[0].to, bad);
});

test('nothing is resent after the SOS ended, and Twilio errors change nothing', async () => {
  const user = await t.newUser();
  await user.post('/sos/trigger', t.DELHI);
  t.sms.delivery = () => { throw Object.assign(new Error('x'), { status: 500 }); };
  await check();
  assert.equal((await summary(user)).contactsAlerted, 2);
  await user.post('/sos/cancel', { secret: t.PASSWORD });
  const sent = t.sms.sent.length;
  t.sms.delivery = () => ({ status: 'failed' });
  await check();
  await sos.runDueDispatches();
  assert.equal(t.sms.sent.length, sent);
});

test('a contact reached once is told "safe" even if a later alert bounced', async () => {
  const user = await t.newUser({ contacts: 1 });
  await user.post('/sos/trigger', {});
  t.sms.delivery = () => ({ status: 'delivered' });
  await check();
  await user.post('/sos/trigger', t.DELHI);
  t.sms.delivery = () => ({ status: 'undelivered' });
  await check();
  await sos.runDueDispatches();
  await check();
  t.sms.sent.length = 0;
  await user.post('/sos/imsafe', { secret: t.PASSWORD });
  assert.equal(t.sms.sent.length, 1);
});

test('reset codes: at most one SMS per minute per account', async (c) => {
  process.env.PASSWORD_RESET_SMS_ENABLED = 'true';
  c.after(() => delete process.env.PASSWORD_RESET_SMS_ENABLED);
  const user = await t.newUser({ contacts: 0 });
  const ask = () => request(t.app).post('/api/auth/forgot-password').send({ email: user.email });
  await Promise.all([ask(), ask(), ask()]);
  await t.until(() => t.sms.sent.length);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(t.sms.sent.length, 1);
  await User.updateOne({ _id: user.id }, { resetCodeExpires: new Date(Date.now() + 8.9 * 60 * 1000) });
  await ask();
  await t.until(() => t.sms.sent.length === 2);
});

test('on Render each visitor has their own limit; elsewhere the header is ignored', async (c) => {
  c.after(() => delete process.env.RENDER);
  const tryLogins = async (header, n) => {
    let last;
    for (let i = 0; i < n; i += 1) {
      last = await request(t.app).post('/api/auth/login').set('cf-connecting-ip', header(i))
        .send({ email: 'a@example.com', password: 'wrong' });
    }
    return last.status;
  };
  assert.equal(await tryLogins((i) => `203.0.113.${i}`, 11), 429, 'forged header does not help');
  t.freshApp();
  process.env.RENDER = 'true';
  assert.equal(await tryLogins(() => '203.0.113.1', 11), 429);
  assert.equal(await tryLogins(() => '203.0.113.2', 1), 401, 'another visitor is not affected');
});

test('missing indexes are created later, and failures are reported', async () => {
  await Incident.collection.dropIndexes();
  assert.equal(await db.ensureIndexes([Incident]), true);
  const active = (await Incident.collection.indexes()).filter((i) => i.unique && i.partialFilterExpression);
  assert.equal(active.length, 1);
  let calls = 0;
  const flaky = { modelName: 'Flaky', createIndexes: async () => { calls += 1; if (calls < 3) throw new Error('down'); } };
  assert.equal(await db.ensureIndexes([flaky], { delays: [1, 1] }), true);
  calls = -10;
  assert.equal(await db.ensureIndexes([flaky], { delays: [1] }), false);
});

test('connection problems are explained without naming the host', () => {
  const dns = Object.assign(new Error('querySrv ENOTFOUND _mongodb._tcp.cluster0.abc.mongodb.net'), { code: 'ENOTFOUND' });
  assert.match(db.explain(dns), /paused or deleted/);
  assert.match(db.explain(Object.assign(new Error('bad auth : authentication failed'), { code: 8000 })), /password/);
  assert.match(db.explain(Object.assign(new Error('Could not connect to any servers'), { name: 'MongooseServerSelectionError' })), /IP access list/);
  assert.doesNotMatch(require('../utils/log').safeError(dns), /cluster0/);
});

test('a bounced alert is resent even when its first attempt had failed to send', async () => {
  const user = await t.newUser({ contacts: 1 });
  t.sms.fail = () => ({ status: 500 });
  await user.post('/sos/trigger', t.DELHI);
  t.sms.fail = () => null;
  await Incident.updateMany({}, { nextDispatchAt: new Date(0), leaseUntil: new Date(0) });
  await sos.runDueDispatches();
  assert.equal(t.sms.sent.length, 1);
  t.sms.delivery = () => ({ status: 'undelivered' });
  for (let i = 0; i < 3; i += 1) {
    await check();
    await sos.runDueDispatches();
  }
  assert.equal(t.sms.sent.length, 2, 'once more, and only once');
});
