const { test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const User = require('../models/User');
const Incident = require('../models/Incident');
const sos = require('../services/sosService');

before(t.start);
after(t.stop);
beforeEach(t.reset);

const makeDue = () => Incident.updateMany({}, { nextDispatchAt: new Date(0), leaseUntil: new Date(0) });

test('sends the alert and keeps the status after a reload', async () => {
  const user = await t.newUser();
  const res = await user.post('/sos/trigger', t.DELHI);
  assert.deepEqual([res.status, res.body.code, res.body.sos.contactsAlerted], [200, 'SENT', 2]);
  assert.match(t.sms.sent[0].body, /q=28\.6139,77\.209/);
  const status = (await user.get('/sos/status')).body;
  assert.equal(status.sosActive, true);
  assert.deepEqual(status.location, { ...t.DELHI, source: 'device' });
  assert.equal(status.sos.contactsAlerted, 2);
});

test('missing or invalid coordinates never block the SOS and never become 0,0', async () => {
  const inputs = [
    {}, { latitude: 0, longitude: 0 }, { latitude: 'abc', longitude: 5 }, { latitude: 95, longitude: 5 },
    { latitude: null, longitude: null }, { latitude: { $gt: 0 }, longitude: 1 }, [], undefined
  ];
  for (const coords of inputs) {
    await t.reset();
    const user = await t.newUser({ contacts: 1 });
    const res = await user.post('/sos/trigger', coords);
    assert.equal(res.status, 200, JSON.stringify(coords));
    assert.equal(res.body.sos.location, null);
    assert.match(t.sms.sent[0].body, /Location unknown/);
    assert.doesNotMatch(t.sms.sent[0].body, /undefined|null|q=0/);
  }
});

test('uses a recent last known location, labelled with its time, but not an old one', async () => {
  const user = await t.newUser({ contacts: 1 });
  await user.put('/auth/location', t.DELHI);
  await user.post('/sos/trigger', {});
  assert.match(t.sms.sent[0].body, /Seen \d+[mh] ago https:\/\/maps\.google\.com\/\?q=28\.6139/);
  await Incident.deleteMany({});
  await User.updateOne({ _id: user.id }, { locationUpdatedAt: new Date(Date.now() - 25 * 3600e3) });
  await user.post('/sos/trigger', {});
  assert.match(t.sms.sent[1].body, /Location unknown/);
});

test('reports honestly when there are no contacts or every SMS fails', async () => {
  const lonely = await t.newUser({ contacts: 0 });
  const none = await lonely.post('/sos/trigger', t.DELHI);
  assert.deepEqual([none.status, none.body.code], [422, 'NO_TRUSTED_CONTACTS']);
  assert.match(none.body.message, /112/);

  const user = await t.newUser();
  t.sms.fail = () => ({ status: 400, code: 21608 });
  const failed = await user.post('/sos/trigger', t.DELHI);
  assert.deepEqual([failed.status, failed.body.code], [502, 'ALERT_FAILED']);
  assert.deepEqual([failed.body.sos.contactsAlerted, failed.body.sos.contactsFailed], [0, 2]);
  assert.match(failed.body.message, /112/);
});

test('partial failure is reported, and pressing again only retries the failed contact', async () => {
  const user = await t.newUser();
  t.sms.fail = (m) => (m.to.endsWith('11') ? { status: 400, code: 21211 } : null);
  const first = await user.post('/sos/trigger', t.DELHI);
  assert.deepEqual([first.status, first.body.code, first.body.sos.contactsAlerted], [200, 'PARTIALLY_SENT', 1]);
  t.sms.fail = () => null;
  const second = await user.post('/sos/trigger', t.DELHI);
  assert.deepEqual([second.body.code, second.body.sos.contactsAlerted], ['SENT', 2]);
  assert.deepEqual(t.sms.sent.map((m) => m.to.slice(-2)), ['10', '11']);
});

test('simultaneous and repeated presses create one SOS and one SMS per contact', async () => {
  const user = await t.newUser();
  t.sms.delay = 100;
  const results = await Promise.all(Array.from({ length: 5 }, () => user.post('/sos/trigger', t.DELHI)));
  results.push(await user.post('/sos/trigger', t.DELHI));
  for (const r of results) assert.deepEqual([r.status, r.body.sos.contactsAlerted], [200, 2]);
  assert.equal(t.sms.sent.length, 2);
  assert.equal(await Incident.countDocuments(), 1);
});

test('messages everyone again when a live location arrives late, or after the cooldown', async () => {
  const user = await t.newUser({ contacts: 1 });
  await user.post('/sos/trigger', {});
  await user.post('/sos/trigger', t.DELHI);
  assert.equal(t.sms.sent.length, 2);
  assert.match(t.sms.sent[1].body, /q=28\.6139/);
  await user.post('/sos/trigger', t.DELHI);
  assert.equal(t.sms.sent.length, 2);
  await Incident.updateMany({}, { lastAlertAt: new Date(Date.now() - 3 * 60e3) });
  await user.post('/sos/trigger', t.DELHI);
  assert.equal(t.sms.sent.length, 3);
});

test('a location arriving while the first alert is still being sent is not lost', async () => {
  const user = await t.newUser({ contacts: 1 });
  t.sms.delay = 400;
  const first = user.post('/sos/trigger', {}).then((r) => r);
  await t.until(() => Incident.countDocuments());
  await Promise.all([first, user.post('/sos/trigger', t.DELHI)]);
  assert.equal(t.sms.sent.length, 2);
  assert.match(t.sms.sent[1].body, /q=28\.6139/);
});

test('still alerts contacts when the SOS cannot be saved, without duplicates', async (c) => {
  const user = await t.newUser();
  const save = mock.method(Incident.prototype, 'save', async () => { throw new Error('disk full'); });
  c.after(() => save.mock.restore());
  const results = await Promise.all([user.post('/sos/trigger', t.DELHI), user.post('/sos/trigger', t.DELHI)]);
  for (const r of results) assert.deepEqual([r.status, r.body.saved, r.body.sos.contactsAlerted], [200, false, 2]);
  assert.equal(t.sms.sent.length, 2);
  assert.equal((await user.get('/sos/status')).body.sosActive, true);
  assert.equal((await user.post('/sos/imsafe', { secret: t.PASSWORD })).body.contactsNotified, 2);
  assert.equal((await user.get('/sos/status')).body.sosActive, false);
});

test('a database outage gives a clear 503 and logs no credentials', async (c) => {
  const user = await t.newUser();
  const find = mock.method(User, 'findById', () => {
    throw Object.assign(new Error('mongodb://user:hunter2@host is down'), { name: 'MongoServerSelectionError' });
  });
  c.after(() => find.mock.restore());
  const res = await user.post('/sos/trigger', t.DELHI);
  assert.deepEqual([res.status, res.body.code], [503, 'SERVICE_UNAVAILABLE']);
  assert.match(res.body.message, /112/);
  assert.doesNotMatch(t.logs.join(), /hunter2/);
});

test('cancel and "I\'m safe" need the PIN or password and tell the contacts', async () => {
  for (const [path, expected] of [['/sos/cancel', /cancelled/], ['/sos/imsafe', /confirmed they are safe/]]) {
    const user = await t.newUser();
    await user.put('/settings/pin', { pin: '4321', password: t.PASSWORD });
    await user.post('/sos/trigger', t.DELHI);
    t.sms.sent.length = 0;
    assert.equal((await user.post(path, {})).status, 400);
    assert.equal((await user.post(path, { secret: { $ne: 1 } })).status, 400);
    assert.equal((await user.post(path, { secret: '0000' })).body.code, 'INVALID_PIN');
    assert.equal(t.sms.sent.length, 0);
    assert.equal((await user.get('/sos/status')).body.sosActive, true);
    const ok = await user.post(path, { secret: '4321' });
    assert.deepEqual([ok.status, ok.body.contactsNotified], [200, 2]);
    assert.match(t.sms.sent[0].body, expected);
    assert.equal((await user.get('/sos/status')).body.sosActive, false);
    assert.equal((await user.post(path, { secret: '4321' })).body.code, 'NO_ACTIVE_SOS');
  }
});

test("one user's credentials cannot end another user's SOS", async () => {
  const victim = await t.newUser();
  const attacker = await t.newUser();
  await victim.post('/sos/trigger', t.DELHI);
  assert.equal((await attacker.post('/sos/cancel', { secret: t.PASSWORD })).status, 409);
  assert.equal((await victim.get('/sos/status')).body.sosActive, true);
});

test('PIN guessing locks, even in parallel, and the lock expires', async () => {
  const user = await t.newUser();
  await user.post('/sos/trigger', t.DELHI);
  const guesses = await Promise.all(Array.from({ length: 12 }, (_, i) => user.post('/sos/cancel', { secret: `00${10 + i}` })));
  assert.equal(guesses.filter((r) => r.status === 403).length, 5);
  assert.equal(guesses.filter((r) => r.status === 429).length, 7);
  assert.equal((await user.post('/sos/cancel', { secret: t.PASSWORD })).status, 429);
  await User.updateOne({ _id: user.id }, { secretLockedUntil: new Date(Date.now() - 1) });
  assert.equal((await user.post('/sos/cancel', { secret: t.PASSWORD })).status, 200);
});

test('contacts cannot be removed during an SOS', async () => {
  const user = await t.newUser();
  const [contact] = (await user.get('/contacts')).body.contacts;
  await user.post('/sos/trigger', t.DELHI);
  assert.equal((await user.del(`/contacts/${contact._id}`)).body.code, 'CONTACTS_LOCKED');
});

test('scheduler retries temporary failures, skips permanent ones, then stops', async () => {
  const user = await t.newUser();
  t.sms.fail = (m) => (m.to.endsWith('10') ? { code: 'ETIMEDOUT' } : { status: 400, code: 21211 });
  assert.equal((await user.post('/sos/trigger', t.DELHI)).status, 502);
  const tried = [];
  t.sms.fail = (m) => {
    tried.push(m.to.slice(-2));
    return { code: 'ETIMEDOUT' };
  };
  for (let i = 0; i < 3; i += 1) {
    await makeDue();
    await sos.runDueDispatches();
  }
  assert.deepEqual(tried, ['10', '10', '10']);
  assert.equal((await Incident.findOne()).nextDispatchAt, null);
});

test('an SOS interrupted by a crash is sent after restart, once', async () => {
  const user = await t.newUser();
  const doc = await User.findById(user.id).lean();
  await sos.buildIncident(doc, { type: 'sos', location: null }).save();
  assert.equal(await sos.runDueDispatches(), 0, 'not before the first sender had its time');
  await makeDue();
  await Promise.all([sos.runDueDispatches(), sos.runDueDispatches()]);
  assert.equal(t.sms.sent.length, 2);
});

test('very frequent SOS requests are limited per user, with the 112 advice', async () => {
  const user = await t.newUser({ contacts: 1 });
  const other = await t.newUser({ contacts: 1 });
  let last;
  for (let i = 0; i < 41; i += 1) last = await user.post('/sos/trigger', t.DELHI);
  assert.equal(last.status, 429);
  assert.match(last.body.message, /112/);
  assert.equal((await other.post('/sos/trigger', t.DELHI)).status, 200);
});

test('history lists only own incidents, without phone numbers', async () => {
  const user = await t.newUser();
  const other = await t.newUser();
  await user.post('/sos/trigger', t.DELHI);
  await user.post('/sos/cancel', { secret: t.PASSWORD });
  const { incidents } = (await user.get('/sos/history')).body;
  assert.deepEqual([incidents.length, incidents[0].status, incidents[0].contactsAlerted], [1, 'cancelled', 2]);
  assert.doesNotMatch(JSON.stringify(incidents), /\+91/);
  assert.equal((await other.get('/sos/history')).body.incidents.length, 0);
});

test('logs contain no phone numbers or coordinates', async () => {
  t.logs.length = 0;
  const user = await t.newUser();
  t.sms.fail = () => ({ status: 400, code: 21211 });
  await user.post('/sos/trigger', t.DELHI);
  assert.ok(t.logs.length);
  assert.doesNotMatch(t.logs.join('\n'), /98765|28\.61/);
});
