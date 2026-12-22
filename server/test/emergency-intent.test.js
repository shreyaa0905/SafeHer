const test = require('node:test');
const assert = require('node:assert/strict');
const { detectEmergency, EMERGENCY_REPLY } = require('../services/emergencyIntent');

// The same lists are in client/src/__tests__/core.test.js: keep both in step.
const EMERGENCIES = [
  'help', 'HELP!!!', 'Helppp me', 'please help me', 'save me', 'sos',
  'Someone is following me',
  'a man is following me and I am scared',
  'someone is following me, how do I get away?',
  'I am being followed home',
  'he is hitting me',
  'i was attacked near the station',
  "I'm in danger",
  'im not safe here',
  'he has a knife',
  'they are trying to kidnap me',
  'someone is breaking in',
  'this is an emergency',
  'call the police now',
  'bachao', 'bachaooo', 'mujhe bachao',
  'koi mera peecha kar raha hai',
  'ek aadmi picha kar rha hai',
  'main khatre mein hoon',
  'madad karo please',
  'madad chahiye',
  'woh mujhe maar raha hai',
  'ladke chhed rahe hai... chhed kar rahe hai',
  'बचाओ',
  'मुझे बचाओ कोई पीछा कर रहा है',
  'मदद करो',
  'मैं खतरे में हूँ',
  'मैं ख़तरे में हूं'
];

const NOT_EMERGENCIES = [
  'What should I do if someone follows me?',
  'what to do if a man is following me at night',
  'If someone is following me, where should I go?',
  'agar koi peecha kar raha ho toh kya karu',
  'अगर कोई पीछा कर रहा हो तो क्या करें',
  'How can I stay safe while travelling at night?',
  'How do I report online harassment?',
  'What are the women helpline numbers in India?',
  'How does SOS alert my contacts?',
  'Tell me about the POSH act and how to file a complaint at work',
  'I am not in danger, just asking about safe cabs',
  'hello',
  'thanks for helping earlier, can you explain zero FIR in simple words?',
  ''
];

test('spots messages from someone who may be in danger now', () => {
  for (const text of EMERGENCIES) {
    assert.equal(detectEmergency(text).emergency, true, `should match: ${text}`);
  }
});

test('leaves questions and "what if" messages to the assistant', () => {
  for (const text of NOT_EMERGENCIES) {
    assert.equal(detectEmergency(text).emergency, false, `should not match: ${text}`);
  }
});

test('the instant reply gives 112, the helplines and the SOS button', () => {
  assert.match(EMERGENCY_REPLY, /Call 112/);
  assert.match(EMERGENCY_REPLY, /1091/);
  assert.match(EMERGENCY_REPLY, /SOS button/);
  assert.ok(EMERGENCY_REPLY.length < 600);
});

test('odd input never throws', () => {
  for (const value of [null, undefined, 42, {}, 'x'.repeat(5000), '\u0000\u202e']) {
    assert.equal(typeof detectEmergency(value).emergency, 'boolean');
  }
});

test('the client copy uses exactly the same patterns and reply', () => {
  const fs = require('fs');
  const path = require('path');
  const code = (file, exportLine) => {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8').replace(/\r\n/g, '\n');
    return source.slice(source.indexOf('const EMERGENCY_REPLY')).replace(exportLine, '').trim();
  };
  assert.equal(
    code('client/src/utils/emergencyIntent.js', 'export { detectEmergency, normalize, EMERGENCY_REPLY };'),
    code('server/services/emergencyIntent.js', 'module.exports = { detectEmergency, normalize, EMERGENCY_REPLY };')
  );
});
