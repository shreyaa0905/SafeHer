const { GoogleGenAI } = require('@google/genai');

// The only file that talks to the Gemini SDK. Everything else calls generate().
// Emergency code (SOS, journeys, SMS, PINs, scheduler) must never import this file:
// test/ai-isolation.test.js checks that.

const DEFAULT_MODELS = { chat: 'gemini-3.6-flash', fallback: 'gemini-3.5-flash-lite' };
const DEFAULT_EMBEDDING = { model: 'gemini-embedding-001', dimensions: 768 };
const MAX_BATCH = 100; // the Gemini API embeds at most 100 texts per request

// Read on every call, so a changed environment variable needs no code change.
const models = () => ({
  chat: process.env.GEMINI_CHAT_MODEL?.trim() || DEFAULT_MODELS.chat,
  fallback: process.env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_MODELS.fallback
});

// Embedding model and size, from GEMINI_EMBED_MODEL and EMBED_DIMENSIONS.
const embeddingConfig = () => {
  const dimensions = Number(process.env.EMBED_DIMENSIONS);
  return {
    model: process.env.GEMINI_EMBED_MODEL?.trim() || DEFAULT_EMBEDDING.model,
    dimensions: Number.isInteger(dimensions) && dimensions >= 128 && dimensions <= 3072 ? dimensions : DEFAULT_EMBEDDING.dimensions
  };
};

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
// responseSchema (a JSON Schema) asks for structured output: the answer is JSON text.
const generate = async ({ model, systemInstruction, history = [], message, timeoutMs, responseSchema }) => {
  const result = await getClient().models.generateContent({
    model,
    contents: toContents(history, message),
    config: {
      systemInstruction,
      ...(responseSchema ? { responseMimeType: 'application/json', responseJsonSchema: responseSchema } : {}),
      httpOptions: { retryOptions: { attempts: 1 } },
      abortSignal: AbortSignal.timeout(timeoutMs)
    }
  });
  const text = (result?.text || '').trim();
  if (!text) throw new Error('empty answer');
  return text;
};

// Embeds up to 100 texts in one request. taskType is RETRIEVAL_DOCUMENT for
// knowledge chunks and RETRIEVAL_QUERY for questions. Same rules as generate():
// no SDK retries, a client-side time limit only (no server deadline).
const embed = async ({ texts, taskType, timeoutMs = 10000 }) => {
  if (!Array.isArray(texts) || !texts.length || texts.length > MAX_BATCH) {
    throw new Error(`embed() takes 1 to ${MAX_BATCH} texts`);
  }
  const { model, dimensions } = embeddingConfig();
  const result = await getClient().models.embedContent({
    model,
    contents: texts,
    config: {
      taskType,
      outputDimensionality: dimensions,
      httpOptions: { retryOptions: { attempts: 1 } },
      abortSignal: AbortSignal.timeout(timeoutMs)
    }
  });
  const vectors = (result?.embeddings || []).map((e) => e?.values);
  if (vectors.length !== texts.length || vectors.some((v) => !Array.isArray(v) || v.length !== dimensions)) {
    throw new Error('unexpected embedding response');
  }
  return { vectors, model, dimensions };
};

module.exports = { generate, embed, models, embeddingConfig, DEFAULT_MODELS, DEFAULT_EMBEDDING, MAX_BATCH };
