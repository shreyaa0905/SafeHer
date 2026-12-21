const { GoogleGenerativeAI } = require('@google/generative-ai');
const ApiError = require('../utils/ApiError');
const { safeError } = require('../utils/log');

// Every Gemini call goes through here. The AI only ever returns text: it has no
// tools and no way to trigger, change or cancel an emergency.
const MODEL = 'gemini-3.6-flash';
// Used when the main model is overloaded or slow. Both tries fit in the app's 35 s limit.
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const TIMEOUT_MS = { [MODEL]: 8000, [FALLBACK_MODEL]: 20000 };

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

const getModel = (model) => {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set');
  return new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
    .getGenerativeModel({ model, systemInstruction: SYSTEM_PROMPT }, { timeout: TIMEOUT_MS[model] });
};

const askModel = async (model, message, history) => {
  const chat = getModel(model).startChat({
    history: history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }))
  });
  const result = await chat.sendMessage(message);
  const text = result.response.text().trim();
  if (!text) throw new Error('empty answer');
  return text.slice(0, 8000);
};

const ask = async (message, history = []) => {
  for (const model of [MODEL, FALLBACK_MODEL]) {
    try {
      return await askModel(model, message, history);
    } catch (error) {
      console.error(`AI request to ${model} failed: ${safeError(error)}`);
    }
  }
  throw new ApiError(503, 'AI_UNAVAILABLE',
    'The AI assistant is unavailable right now. In an emergency call 112 (women helpline 1091) or use the SOS button.');
};

module.exports = { ask, MODEL };
