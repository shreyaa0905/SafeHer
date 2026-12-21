const test = require('node:test');
const assert = require('node:assert');
const { messages, MAX_LENGTH } = require('../config/smsService');

// GSM-7 basic character set. Extension characters ({}[]~^|\ and the euro sign) are left out
// on purpose: each one costs two characters.
const GSM7 = new Set([...'@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà']);
const nonGsm = (text) => [...text].filter((ch) => !GSM7.has(ch));

const NAME = 'Anushka Raghavendran'; // 20 characters
const PLACE = 'Koramangala 5th Blk.'; // 20 characters
const hoursAgo = (h) => new Date(Date.now() - h * 3600000);
// The longest coordinates possible after rounding to 5 decimals, and a typical Indian one
const places = [
  { latitude: -89.123456, longitude: -179.123456 },
  { latitude: 12.9351929, longitude: 77.6244807 }
];
const locations = [null, ...places.flatMap((p) => [
  { ...p, source: 'device', recordedAt: new Date() },
  { ...p, source: 'last_known', recordedAt: hoursAgo(23.9) },
  { ...p, source: 'last_known', recordedAt: hoursAgo(0.5) }
])];

const all = [
  ...locations.map((l) => ['sos', messages.sos(NAME, l)]),
  ...locations.map((l) => ['journey', messages.journey(NAME, l, { destination: PLACE, expectedAt: new Date() })]),
  ['safe', messages.safe(NAME)],
  ['cancelled', messages.cancelled(NAME)],
  ['reminder', messages.reminder(PLACE)],
  ['resetCode', messages.resetCode('12345678')]
];

test('every SMS fits one segment after the trial prefix and is plain GSM-7', () => {
  assert.equal(new Set(all.map(([kind]) => kind)).size, Object.keys(messages).length, 'every message kind is checked');
  for (const [kind, text] of all) {
    assert.ok(text.length <= MAX_LENGTH, `${kind} is ${text.length} characters: ${text}`);
    assert.ok(('Sent from your Twilio trial account - ' + text).length <= 160, kind);
    assert.deepEqual(nonGsm(text), [], `${kind} has non-GSM characters`);
  }
  assert.equal(MAX_LENGTH, 120);
});

test('SMS texts keep their meaning', () => {
  const at = { latitude: 12.9351929, longitude: 77.6244807 };
  assert.equal(messages.sos(NAME, { ...at, source: 'device' }),
    'SafeHer SOS: Anushka Raghavendran needs help. Location: https://maps.google.com/?q=12.93519,77.62448 Call them now.');
  assert.match(messages.sos(NAME, { ...at, source: 'last_known', recordedAt: hoursAgo(3) }), /needs help\. Seen 3h ago https:\/\/maps\.google\.com\/\?q=12\.93519,77\.62448 /);
  assert.match(messages.sos(NAME, { ...at, source: 'last_known', recordedAt: hoursAgo(0.25) }), /Seen 15m ago /);
  assert.match(messages.sos(NAME, null), /needs help\. Location unknown\. Call them now\.$/);
  assert.match(messages.sos(NAME, locations[2]), /Seen 24h ago https:\/\/maps\.google\.com\/\?q=-89\.12346,-179\.12346 Call them\.$/);
  assert.match(messages.journey(NAME, { ...at, source: 'device' }, { destination: PLACE }), /^SafeHer: Anushka Raghavendran late to Koramangala 5th Blk\. Location: https/);
  assert.match(messages.safe(NAME), /confirmed they are safe/);
  assert.match(messages.cancelled(NAME), /cancelled their SOS alert.*PIN or password/);
  assert.match(messages.reminder(PLACE), /should have reached Koramangala.*contacts get alerted in 5 min/);
  assert.match(messages.resetCode('12345678'), /reset code is 12345678\. It expires in 10 minutes/);
});
