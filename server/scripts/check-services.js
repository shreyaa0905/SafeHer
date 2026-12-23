// npm run check: are MongoDB, Twilio and Gemini reachable with the values in .env?
// Read-only. It sends no SMS, asks the AI nothing, changes no data and prints no secrets.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const { checkEnv } = require('../config/env');
const { explain } = require('../config/db');

const getJson = async (url, headers) => {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  return { status: response.status, body: await response.json().catch(() => ({})) };
};
const pass = (message) => ({ ok: true, message });
const fail = (message) => ({ ok: false, message });

const checkMongo = async () => {
  try {
    // No models are loaded here, so connecting creates no collections or indexes.
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
    await mongoose.connection.db.command({ ping: 1 });
    const users = await mongoose.connection.db.collection('users').estimatedDocumentCount();
    return pass(`connected, ${users ? 'existing user data found' : 'but there are no users in this database'}`);
  } catch (error) {
    return fail(explain(error));
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
};

const checkTwilio = async () => {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: secret, TWILIO_PHONE_NUMBER: from } = process.env;
  const headers = { Authorization: `Basic ${Buffer.from(`${sid}:${secret}`).toString('base64')}` };
  const base = `https://api.twilio.com/2010-04-01/Accounts/${sid}`;
  const account = await getJson(`${base}.json`, headers);
  if (account.status !== 200) return fail(`Twilio rejected the credentials (HTTP ${account.status})`);
  if (account.body.status !== 'active') return fail(`the Twilio account is ${account.body.status}`);
  const numbers = await getJson(`${base}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(from)}`, headers);
  if (!numbers.body.incoming_phone_numbers?.[0]?.capabilities?.sms) {
    return fail('TWILIO_PHONE_NUMBER is not an SMS number of this account');
  }
  if (account.body.type === 'Trial') {
    const verified = await getJson(`${base}/OutgoingCallerIds.json?PageSize=100`, headers);
    return fail(`TRIAL account: SMS can only reach the ${verified.body.outgoing_caller_ids?.length ?? '?'} verified number(s)`);
  }
  return pass('credentials and sender number are valid (delivery itself is not tested)');
};

const checkGemini = async () => {
  const MODEL = require('../services/geminiClient').models().chat;
  const { status } = await getJson(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}`,
    { 'x-goog-api-key': process.env.GEMINI_API_KEY });
  return status === 200 ? pass(`the key is valid and ${MODEL} exists`) : fail(`Gemini answered HTTP ${status}`);
};

const main = async () => {
  const { fatal, warnings } = checkEnv();
  [...fatal.map((name) => `${name} is missing`), ...warnings].forEach((text) => console.log(`WARN    ${text}`));
  const checks = { MongoDB: checkMongo, Twilio: checkTwilio, Gemini: checkGemini };
  const results = await Promise.all(Object.entries(checks).map(async ([name, run]) => {
    const result = await run().catch((error) => fail(`could not be reached (${error.name})`));
    console.log(`${result.ok ? 'OK     ' : 'PROBLEM'} ${name}: ${result.message}`);
    return result.ok;
  }));
  process.exitCode = results.every(Boolean) && !fatal.length ? 0 : 1;
};
main();
