const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const ChatSession = require('../models/ChatSession');
const AiUsage = require('../models/AiUsage');
const aiBudget = require('../services/aiBudget');
const { DEFAULT_MODELS } = require('../services/geminiClient');

before(t.start);
after(t.stop);
beforeEach(t.reset);

const ENV = ['GEMINI_CHAT_MODEL', 'GEMINI_FALLBACK_MODEL', 'AI_DAILY_BUDGET'];
afterEach(() => { for (const name of ENV) delete process.env[name]; });

const QUESTION = 'How do I stay safe on a night bus?';

test('a message from someone in danger gets 112 and SOS at once, with no AI call', async () => {
  const user = await t.newUser({ contacts: 0 });
  for (const message of ['Someone is following me', 'bachao koi peecha kar raha hai', 'मुझे बचाओ']) {
    const res = await user.post('/chat/message', { message });
    assert.equal(res.status, 200);
    assert.equal(res.body.emergency, true);
    assert.match(res.body.message, /Call 112/);
    assert.match(res.body.message, /SOS button/);
  }
  assert.equal(t.ai.calls.length, 0);
  assert.equal(await ChatSession.countDocuments(), 0);
});

test('the emergency reply works even when Gemini is down or the budget is used up', async () => {
  const user = await t.newUser({ contacts: 0 });
  t.ai.reply = () => { throw new Error('503'); };
  process.env.AI_DAILY_BUDGET = '1';
  await AiUsage.create({ day: aiBudget.today(), key: 'global', count: 1 });
  const res = await user.post('/chat/message', { message: 'help me please' });
  assert.deepEqual([res.status, res.body.emergency], [200, true]);
  assert.equal(t.ai.calls.length, 0);
});

test('ordinary questions still go to the assistant and keep the conversation', async () => {
  const user = await t.newUser({ contacts: 0 });
  const first = await user.post('/chat/message', { message: QUESTION });
  assert.deepEqual([first.status, first.body.emergency, first.body.message], [200, false, 'Stay calm.']);
  const second = await user.post('/chat/message', { message: 'What if someone follows me?', conversationId: first.body.conversationId });
  assert.equal(second.body.emergency, false);
  assert.equal(t.ai.calls.length, 2);
  assert.equal(t.ai.calls[1].history.length, 2);
});

test('model names come from environment variables, with the old models as defaults', async () => {
  const user = await t.newUser({ contacts: 0 });
  await user.post('/chat/message', { message: QUESTION });
  assert.equal(t.ai.calls[0].model, DEFAULT_MODELS.chat);

  process.env.GEMINI_CHAT_MODEL = 'main-test-model';
  process.env.GEMINI_FALLBACK_MODEL = 'backup-test-model';
  t.ai.reply = (message, model) => {
    if (model === 'main-test-model') throw new Error('overloaded');
    return 'From the backup.';
  };
  const res = await user.post('/chat/message', { message: QUESTION });
  assert.equal(res.body.message, 'From the backup.');
  assert.deepEqual(t.ai.calls.slice(1).map((c) => c.model), ['main-test-model', 'backup-test-model']);
});

test('the SDK never retries by itself and every request has a hard time limit', async () => {
  const user = await t.newUser({ contacts: 0 });
  await user.post('/chat/message', { message: QUESTION });
  assert.equal(t.ai.options.httpOptions.retryOptions.attempts, 1);
  const { config } = t.ai.calls[0];
  assert.equal(config.httpOptions.retryOptions.attempts, 1);
  assert.ok(config.abortSignal instanceof AbortSignal);
  assert.match(config.systemInstruction, /SafeHer AI/);
});

// Gemini treats httpOptions.timeout as a server-side deadline and rejects
// anything under 10 s ("Manually set deadline 8s is too short"), which broke
// every chat answer. The time limit must come from the AbortSignal alone.
test('no request sends Gemini a deadline (httpOptions.timeout) or any timeout under 10 s', async () => {
  const user = await t.newUser({ contacts: 0 });
  t.ai.reply = (message, model) => {
    if (t.ai.calls.length === 1) throw new Error('overloaded');
    return 'From the backup.';
  };
  const res = await user.post('/chat/message', { message: QUESTION });
  assert.equal(res.body.message, 'From the backup.');
  assert.equal(t.ai.calls.length, 2, 'main model and fallback were both tried');
  const findTimeouts = (value, path, found) => {
    if (!value || typeof value !== 'object' || value instanceof AbortSignal) return found;
    for (const [key, inner] of Object.entries(value)) {
      const here = `${path}.${key}`;
      if (/timeout|deadline/i.test(key)) found.push({ here, inner });
      findTimeouts(inner, here, found);
    }
    return found;
  };
  for (const call of t.ai.calls) {
    assert.equal(call.config.httpOptions?.timeout, undefined, 'httpOptions.timeout must not be set');
    for (const { here, inner } of findTimeouts(call.config, 'config', [])) {
      assert.ok(!(typeof inner === 'number' && inner < 10000), `${here} = ${inner} is under 10 s`);
    }
    assert.ok(call.config.abortSignal instanceof AbortSignal, 'the time limit comes from the AbortSignal');
  }
  assert.equal(t.ai.options.httpOptions?.timeout, undefined, 'no client-wide deadline either');
});

test('without AI_DAILY_BUDGET there is no daily limit and nothing is stored', async () => {
  const user = await t.newUser({ contacts: 0 });
  for (let i = 0; i < 3; i += 1) assert.equal((await user.post('/chat/message', { message: QUESTION })).status, 200);
  assert.equal(await AiUsage.countDocuments(), 0);
  for (const value of ['0', '-5', 'abc', '2.5', '']) {
    process.env.AI_DAILY_BUDGET = value;
    assert.equal((await user.post('/chat/message', { message: QUESTION })).status, 200, `budget "${value}" means off`);
  }
});

test('the daily budget refuses politely, with helplines, once it is used up', async () => {
  process.env.AI_DAILY_BUDGET = '2';
  const user = await t.newUser({ contacts: 0 });
  assert.equal((await user.post('/chat/message', { message: QUESTION })).status, 200);
  assert.equal((await user.get('/chat/tips?situation=night%20bus')).status, 200, 'tips use the same budget');
  const refused = await user.post('/chat/message', { message: QUESTION });
  assert.deepEqual([refused.status, refused.body.code], [429, 'AI_BUDGET_EXCEEDED']);
  assert.match(refused.body.message, /112/);
  assert.match(refused.body.message, /1091/);
  assert.equal(t.ai.calls.length, 2);
  assert.deepEqual(await aiBudget.usage(), { day: aiBudget.today(), used: 2, limit: 2 });
});

test('the budget is shared by all users, survives a restart and never goes over under load', async () => {
  process.env.AI_DAILY_BUDGET = '3';
  const a = await t.newUser({ contacts: 0 });
  const b = await t.newUser({ contacts: 0 });
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 ? a : b).post('/chat/message', { message: QUESTION })));
  const codes = results.map((r) => r.status).sort();
  assert.deepEqual(codes, [200, 200, 200, 429, 429, 429, 429, 429]);
  assert.equal(t.ai.calls.length, 3);
  assert.equal((await AiUsage.findOne({ day: aiBudget.today() })).count, 3);

  t.freshApp(); // a new app instance: in-memory state is gone, the count is not
  const after = await a.post('/chat/message', { message: QUESTION });
  assert.equal(after.status, 429);
});

test('a new day starts a new count, using India time', () => {
  assert.equal(aiBudget.today(new Date('2026-12-22T18:29:00Z')), '2026-12-22');
  assert.equal(aiBudget.today(new Date('2026-12-22T18:31:00Z')), '2026-12-23');
});
