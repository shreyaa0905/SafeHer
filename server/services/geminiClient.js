const { GoogleGenAI } = require('@google/genai');

// The only file that talks to the Gemini SDK. Everything else calls generate().
// Emergency code (SOS, journeys, SMS, PINs, scheduler) must never import this file:
// test/ai-isolation.test.js checks that.

const DEFAULT_MODELS = { chat: 'gemini-3.6-flash', fallback: 'gemini-3.5-flash-lite' };

// Read on every call, so a changed environment variable needs no code change.
const models = () => ({
  chat: process.env.GEMINI_CHAT_MODEL?.trim() || DEFAULT_MODELS.chat,
  fallback: process.env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_MODELS.fallback
});

let client = null;
let clientKey = null;
const getClient = () => {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  if (!client || clientKey !== key) {
    // The SDK retries up to 5 times with long waits by default. SafeHer has its own
    // fallback model and a 35 s limit in the app, so the SDK must not retry.
    client = new GoogleGenAI({ apiKey: key, httpOptions: { retryOptions: { attempts: 1 } } });
    clientKey = key;
  }
  return client;
};

const toContents = (history, message) => [
  ...history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
  { role: 'user', parts: [{ text: message }] }
];

// One request, no retries. Throws on error, timeout or an empty answer.
// The time limit is enforced here with an AbortSignal only. Do not set
// httpOptions.timeout: the SDK sends it to Gemini as a server-side deadline,
// and Gemini rejects any deadline under 10 s with 400 INVALID_ARGUMENT.
const generate = async ({ model, systemInstruction, history = [], message, timeoutMs }) => {
  const result = await getClient().models.generateContent({
    model,
    contents: toContents(history, message),
    config: {
      systemInstruction,
      httpOptions: { retryOptions: { attempts: 1 } },
      abortSignal: AbortSignal.timeout(timeoutMs)
    }
  });
  const text = (result?.text || '').trim();
  if (!text) throw new Error('empty answer');
  return text;
};

module.exports = { generate, models, DEFAULT_MODELS };
