const ApiError = require('../utils/ApiError');
const { safeError } = require('../utils/log');
const gemini = require('./geminiClient');
const aiBudget = require('./aiBudget');

// Every Gemini call goes through ask(). The AI only ever returns text: it has no
// tools and no way to trigger, change or cancel an emergency.

// Main model first; the fallback is used when it is overloaded or slow.
// Both tries fit in the app's 35 s limit.
const TIMEOUT_MS = { chat: 8000, fallback: 20000 };

const SYSTEM_PROMPT = `You are SafeHer AI, a personal safety assistant for women in India.
Your job is to:
1. Answer safety related questions
2. Provide emergency advice
3. Suggest precautions
4. Provide calming support in stressful situations

Always be calm, clear, concise and action oriented.

If someone is in immediate danger always tell them to:
1. Call 112 immediately
2. Press the SOS button on the app's home screen
3. Share their location with trusted contacts

Important emergency numbers for India:
- Police: 100
- Ambulance: 108
- All in one: 112
- Women helpline: 1091

You cannot trigger or cancel an SOS, contact anyone, or see the user's location. Never claim you did.
Never invent addresses, phone numbers or names of police stations or hospitals. For nearby places tell
the user to use the "Find nearby" buttons in this chat, or to call 112.
You are NOT a replacement for emergency services.`;

// Main model, then the fallback model. No budget check: callers take the budget.
// fastFirst: short tasks (such as a category suggestion) try the fast model first.
const complete = async ({ systemInstruction, history = [], message, responseSchema, fastFirst = false }) => {
  const { chat, fallback } = gemini.models();
  const tries = fastFirst
    ? [[fallback, TIMEOUT_MS.chat], [chat, TIMEOUT_MS.chat]]
    : [[chat, TIMEOUT_MS.chat], [fallback, TIMEOUT_MS.fallback]];
  for (const [model, timeoutMs] of tries) {
    try {
      const text = await gemini.generate({ model, systemInstruction, history, message, timeoutMs, responseSchema });
      return text.slice(0, 8000);
    } catch (error) {
      console.error(`AI request to ${model} failed: ${safeError(error)}`);
    }
  }
  throw new ApiError(503, 'AI_UNAVAILABLE',
    'The AI assistant is unavailable right now. In an emergency call 112 (women helpline 1091) or use the SOS button.');
};

const ask = async (message, history = []) => {
  await aiBudget.take();
  return complete({ systemInstruction: SYSTEM_PROMPT, history, message });
};

module.exports = { ask, complete, TIMEOUT_MS };
