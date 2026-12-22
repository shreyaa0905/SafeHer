// Spots messages from someone who may be in danger right now, before any AI call.
// No network, no AI: plain patterns in English, Hindi and Hinglish.
// A false alarm only shows a short safety card; a missed emergency costs far more,
// so short calls for help count too. Questions about what to do *if* something
// happens are left to the assistant.
// The client has a copy in client/src/utils/emergencyIntent.js: keep them in step.

const EMERGENCY_REPLY = [
  '**If you are in danger right now:**',
  '1. **Call 112** (police, ambulance, fire). Women helpline: **1091** or **181**.',
  '2. **Press the SOS button** on the home screen. It sends your location to your trusted contacts.',
  '3. Move towards a busy, well lit place or an open shop, and stay on the phone if you can.',
  '',
  'If you are not in danger right now, tell me a little more about what you need and I will help.'
].join('\n');

const normalize = (text) => String(text || '')
  .normalize('NFKC')
  .toLowerCase()
  .replace(/\u093c/g, '') // Devanagari nukta: ख़ and ख match the same
  .replace(/[’']/g, '')
  .replace(/[^a-z0-9\u0900-\u097f]+/g, ' ')
  .replace(/(.)\1{2,}/g, '$1') // "helppp", "bachaooo"
  .trim();

const PATTERNS = [
  // English
  ['plea', /\b(save me|help me please|please help me|somebody help|someone help)\b/],
  ['threat', /\b(some ?one|somebody|a man|a guy|a stranger|he|they|men|guys|a group)( is| are|s)? (following|chasing|stalking|attacking|hitting|beating|touching|grabbing|harassing|threatening|choking) me\b/],
  ['being', /\b(being|getting) (followed|chased|attacked|stalked|harassed|beaten|kidnapped|abducted|molested|assaulted|raped|touched)\b/],
  ['doing to me', /\b(following|chasing|attacking|hitting|beating|groping|molesting|kidnapping|abducting|raping|assaulting|choking|strangling) me\b/],
  ['happened', /\b(i was|i ve been|i have been|i got|just got|ive been) (raped|attacked|assaulted|kidnapped|abducted|molested|drugged|stabbed)\b/],
  ['state', /\b(i am|i m|im) (in danger|not safe|unsafe|trapped|locked in|kidnapped|scared for my life)\b/],
  ['weapon', /\b(he|someone|somebody|a man|they) (has|have|got|is holding) a (knife|gun|weapon)\b/],
  ['attempt', /\b(trying|tried) to (rape|kidnap|abduct|kill|grab|strangle|drag) me\b/],
  ['break in', /\b(some ?one|somebody|he|they) (is |are )?(breaking|broke) in/],
  ['declared', /\b(it s|its|this is) an emergency\b/],
  ['police', /\b(call|send|get) (the )?police (now|for me|here)\b/],
  // Hinglish (Hindi in Latin letters)
  ['bachao', /\b(bacha+o+|bachaiye|bacha lo|bachalo|mujhe bacha)\b/],
  ['madad karo', /\b(madad|help) (karo|kariye|kijiye|kro)\b/],
  ['peecha', /\b(peecha|picha|pichha|peechha|peeche|piche|pichhe) (kar|kr) (raha|rahi|rahe|rha|rhe|rhi)\b/],
  ['khatre', /\b(khatre|khatra) (me|mein|mai|main) (hu|hoon|hun|hoo)\b/],
  ['mujhe', /\b(mujhe|muje) (maar|mar|pakad|chhed|chhu|utha|uthaa) ?(raha|rahe|rahi|rha|rhe|liya|lia)\b/],
  ['chhed', /\b(chhed|chhedkhani|chhedchhad|zabardasti|jabardasti) (kar|kr) (raha|rahe|rahi|rha|rhe)\b/],
  // Hindi (Devanagari). \b only works for Latin letters, so these are plain matches.
  ['बचाओ', /(बचाओ|बचा लो|मुझे बचा)/],
  ['मदद करो', /(मदद करो|मदद कीजिए|मदद करें|मदद करे)/],
  ['पीछा', /पीछा कर रह/],
  ['खतरे', /खतरे में ह/],
  ['मार रहा', /(मुझे मार रह|छेड़ रह|छेड रह|जबरदस्ती कर)/]
];

// A very short message that is just a call for help, e.g. "help", "help!!", "sos", "madad chahiye"
const SHORT_CALL = /\b(help|sos|emergency|danger|bachao|madad)\b|मदद|बचाओ/;
const SHORT_WORDS = 4;

// "What should I do if someone follows me?" is a question, not an emergency.
// Kept narrow on purpose: "someone is following me, how do I get away" must still match.
const CONDITIONAL = /\b(what if|(what|how) (should|do|can) i do if|what to do if|if (some ?one|somebody|a man|a guy|a stranger|anyone)|in case (some ?one|somebody|of)|agar koi|agar mujhe)\b|अगर कोई|अगर मुझे/;

const detectEmergency = (text) => {
  const normal = normalize(text);
  if (!normal) return { emergency: false, matched: null };
  if (CONDITIONAL.test(normal)) return { emergency: false, matched: null };
  const hit = PATTERNS.find(([, pattern]) => pattern.test(normal));
  if (hit) return { emergency: true, matched: hit[0] };
  if (normal.split(' ').length <= SHORT_WORDS && SHORT_CALL.test(normal)) return { emergency: true, matched: 'short call' };
  return { emergency: false, matched: null };
};

module.exports = { detectEmergency, normalize, EMERGENCY_REPLY };
