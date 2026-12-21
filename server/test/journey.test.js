const { test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const User = require('../models/User');
const Journey = require('../models/Journey');
const Incident = require('../models/Incident');
const scheduler = require('../services/scheduler');

before(t.start);
after(t.stop);
beforeEach(t.reset);

const trip = { destination: 'Home', etaMinutes: '30', safePin: '1234' };
const MIN = 60e3;

// Moves the stored deadlines into the past instead of waiting.
const advance = async (minutes) => {
  for (const j of await Journey.find({ open: true })) {
    await Journey.updateOne({ _id: j._id }, {
      startedAt: new Date(j.startedAt - minutes * MIN),
      eta: new Date(j.eta - minutes * MIN),
      escalateAt: new Date(j.escalateAt - minutes * MIN),
      leaseUntil: new Date(0)
    });
  }
};

test('ETA "30" and 30 both escalate after 35 minutes (it was 305)', async () => {
  for (const etaMinutes of ['30', 30]) {
    await t.reset();
    const user = await t.newUser();
    const began = Date.now();
    const { status, body } = await user.post('/journey/start', { ...trip, etaMinutes });
    assert.equal(status, 200);
    const minutes = (d) => Math.round((new Date(d) - began) / MIN);
    assert.deepEqual([minutes(body.journey.eta), minutes(body.journey.escalateAt)], [30, 35]);
    assert.doesNotMatch(JSON.stringify(body), /\$2|pin/i);
  }
});

test('rejects bad ETA, PIN and destination values', async () => {
  const user = await t.newUser();
  const invalid = [
    { etaMinutes: -5 }, { etaMinutes: '-5' }, { etaMinutes: 0 }, { etaMinutes: 'abc' }, { etaMinutes: '' }, { etaMinutes: null },
    { etaMinutes: 1.5 }, { etaMinutes: 1441 }, { etaMinutes: '1e3' }, { etaMinutes: [30] }, { etaMinutes: undefined },
    { safePin: 'abcd' }, { safePin: '123' }, { safePin: 1234 }, { safePin: ['1', '2', '3', '4'] },
    { destination: ' ' }, { destination: { $gt: '' } }
  ];
  for (const bad of invalid) {
    t.freshApp();
    assert.equal((await user.post('/journey/start', { ...trip, ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal(await Journey.countDocuments(), 0);
});

test('needs a trusted contact', async () => {
  const user = await t.newUser({ contacts: 0 });
  assert.equal((await user.post('/journey/start', trip)).body.code, 'NO_TRUSTED_CONTACTS');
});

test('only one journey at a time, so the PIN cannot be swapped', async () => {
  const user = await t.newUser();
  const results = await Promise.all([1, 2, 3].map(() => user.post('/journey/start', trip)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409]);
});

test('timeline: nothing early, one reminder at the ETA, one alert after the grace period', async () => {
  const user = await t.newUser();
  await user.put('/auth/location', t.DELHI);
  await user.post('/journey/start', trip);
  await advance(29);
  await scheduler.tick();
  assert.equal(t.sms.sent.length, 0);

  await advance(2);
  await scheduler.tick();
  await scheduler.tick();
  assert.equal(t.sms.sent.length, 1);
  assert.match(t.sms.sent[0].body, /should have reached Home/);

  await advance(3);
  await scheduler.tick();
  assert.equal(t.sms.sent.length, 1);

  await advance(2);
  await scheduler.tick();
  await scheduler.tick();
  assert.equal(t.sms.sent.length, 3);
  assert.match(t.sms.sent[1].body, /late to Home\. Seen \d+[mh] ago https:\/\/maps\.google\.com\/\?q=28\.6139/);
  assert.equal((await user.get('/sos/status')).body.sos.type, 'journey');
  assert.equal((await user.get('/journey/status')).body.journey.status, 'escalated');
});

test('several scheduler instances at once still send each alert only once', async () => {
  for (let i = 0; i < 3; i += 1) await (await t.newUser()).post('/journey/start', trip);
  await advance(36);
  await Promise.all(Array.from({ length: 6 }, () => scheduler.tick()));
  assert.equal(t.sms.sent.length, 6);
  assert.equal(await Incident.countDocuments(), 3);
});

test('a journey that came due while the server was down is escalated on the next run', async () => {
  const user = await t.newUser();
  await user.post('/journey/start', trip);
  await advance(600);
  const jobs = scheduler.start(50);
  await t.until(() => t.sms.sent.length === 2);
  await new Promise((r) => setTimeout(r, 200));
  await jobs.stop();
  assert.equal(t.sms.sent.length, 2);
});

test('a crash between claiming and alerting is recovered', async () => {
  const user = await t.newUser();
  await user.post('/journey/start', trip);
  await advance(36);
  await Journey.updateMany({}, { status: 'escalated', leaseUntil: new Date(0) });
  await scheduler.tick();
  assert.equal(t.sms.sent.length, 2);
});

test('failed reminders and deleted users do not stop anyone else', async () => {
  const [a, b, c] = [await t.newUser(), await t.newUser(), await t.newUser()];
  for (const u of [a, b, c]) await u.post('/journey/start', trip);
  await User.deleteOne({ _id: b.id });
  await advance(31);
  t.sms.fail = () => ({ status: 400, code: 21211 });
  await scheduler.tick();
  assert.equal((await Journey.findOne({ user: a.id })).reminder, 'failed');

  t.sms.fail = () => null;
  await advance(5);
  const find = User.findById;
  const broken = mock.method(User, 'findById', function findById(id, ...rest) {
    if (String(id) === a.id) throw new Error('boom');
    return find.call(this, id, ...rest);
  });
  await scheduler.tick();
  broken.mock.restore();
  assert.equal(t.sms.sent.length, 2, 'c was alerted although a failed');
  await advance(0);
  await scheduler.tick();
  assert.equal(t.sms.sent.length, 4, 'a is retried and alerted');
});

test('arrival needs the right PIN, tells contacts and prevents any later alert', async () => {
  const user = await t.newUser();
  await user.post('/journey/start', trip);
  assert.equal((await user.post('/journey/arrived', { pin: '9999' })).status, 403);
  assert.equal((await user.post('/journey/arrived', {})).status, 400);
  const ok = await user.post('/journey/arrived', { pin: '1234' });
  assert.deepEqual([ok.status, ok.body.contactsNotified], [200, 2]);
  await Journey.updateMany({}, { eta: new Date(0), escalateAt: new Date(0) });
  await user.post('/journey/start', trip);
  t.sms.sent.length = 0;
  await scheduler.tick();
  assert.equal(t.sms.sent.length, 0, 'the old journey is silent during the next one');
});

test('cancelling needs the PIN or password', async () => {
  const user = await t.newUser();
  await user.post('/journey/start', trip);
  assert.equal((await user.post('/journey/cancel')).status, 400);
  assert.equal((await user.post('/journey/cancel', { secret: '0000' })).status, 403);
  assert.equal((await user.post('/journey/cancel', { secret: '1234' })).status, 200);
  assert.equal(t.sms.sent.length, 0);
  assert.equal((await user.post('/journey/cancel', { secret: '1234' })).body.code, 'NO_ACTIVE_JOURNEY');
});

test('after escalation, the journey PIN ends both the journey and the SOS', async () => {
  for (const path of ['/journey/arrived', '/sos/imsafe']) {
    await t.reset();
    const user = await t.newUser();
    await user.post('/journey/start', trip);
    await advance(36);
    await scheduler.tick();
    t.sms.sent.length = 0;
    assert.equal((await user.post(path, { secret: '1234' })).status, 200);
    assert.equal(t.sms.sent.length, 2);
    assert.match(t.sms.sent[0].body, /confirmed they are safe/);
    assert.equal((await user.get('/sos/status')).body.sosActive, false);
    assert.equal((await user.get('/journey/status')).body.journey.active, false);
  }
});

test('arrival racing escalation never leaves an open emergency', async () => {
  for (let i = 0; i < 12; i += 1) {
    await t.reset();
    const user = await t.newUser({ contacts: 1 });
    await user.post('/journey/start', trip);
    await advance(36);
    const late = new Promise((r) => setTimeout(r, i * 12)).then(() => scheduler.tick());
    const [arrived] = await Promise.all([user.post('/journey/arrived', { pin: '1234' }), late]);
    assert.equal(arrived.status, 200);
    assert.equal(await Incident.countDocuments({ status: 'active' }), 0);
    assert.equal(await Journey.countDocuments({ open: true }), 0);
    const bodies = t.sms.sent.map((m) => m.body);
    assert.ok(bodies.filter((b) => /ALERT/.test(b)).length <= 1);
    assert.ok(bodies.some((b) => /confirmed they are safe\./.test(b)));
  }
});

test('an overdue journey during a manual SOS does not alert twice', async () => {
  const user = await t.newUser();
  await user.post('/journey/start', trip);
  await user.post('/sos/trigger', t.DELHI);
  await advance(36);
  await scheduler.tick();
  await scheduler.tick();
  assert.equal(t.sms.sent.length, 2);
  assert.equal((await user.post('/sos/imsafe', { secret: '1234' })).status, 200);
  await scheduler.tick();
  assert.equal(t.sms.sent.filter((m) => /needs help|late to/.test(m.body)).length, 2);
  assert.equal((await user.get('/journey/status')).body.journey.active, false);
});
