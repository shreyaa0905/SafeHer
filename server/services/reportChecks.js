// Rule-based checks on danger reports. No AI: these run whether or not
// REPORT_AI_ENABLED is set, and cost nothing.

const getDistanceKm = require('../utils/distance');

// ---------- personal data and links ----------

const PATTERNS = {
  email: /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi,
  // 10 to 13 digits, optionally with +, spaces, dots or dashes between them
  // (mobile numbers, landlines with STD code, Aadhaar-like numbers)
  phone: /\+?\d(?:[\s.-]?\d){9,12}(?!\d)/g,
  link: /\b(?:https?:\/\/|www\.)[^\s<>"']+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|net|org|io|ly|me|co|xyz|info|app|link|site|online|biz|gl)\b(?:\/[^\s<>"']*)?/gi
};
const LABELS = { phone: '[phone number hidden]', email: '[email hidden]', link: '[link hidden]' };

// Which kinds of personal data or links a text contains: a subset of ['phone', 'email', 'link'].
const detectSensitive = (...texts) => {
  const text = texts.filter(Boolean).join('\n');
  // an email address also looks like a link (example.com), so emails are removed first
  const withoutEmails = text.replace(PATTERNS.email, ' ');
  const found = [];
  // match() (unlike test()) always starts from the beginning of the text with a /g pattern
  if (text.match(PATTERNS.phone)) found.push('phone');
  if (text.match(PATTERNS.email)) found.push('email');
  if (withoutEmails.match(PATTERNS.link)) found.push('link');
  return found;
};

// The text with personal data and links replaced by a label. Used only for what other
// people see: the stored report keeps exactly what its author wrote.
const redact = (text = '') => text
  .replace(PATTERNS.email, LABELS.email)
  .replace(PATTERNS.link, LABELS.link)
  .replace(PATTERNS.phone, LABELS.phone);

// ---------- duplicates ----------

const DUPLICATE = { meters: 150, days: 7, similarity: 0.6 };

const STOP = new Set(('a an the and or but of to in on at for from by with near is are was were be been '
  + 'this that there here it its my me i we our they them he she his her you your very so too also '
  + 'hai hain ka ki ke ko se me mein par aur ek bahut wala wali wale tha thi the').split(' '));

// Lower case words without stop words, with a very small suffix strip so that
// "harassing", "harassed" and "harass" count as the same word.
const words = (text = '') => new Set(
  text.toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 5 ? w.replace(/(ing|ed|es|s)$/, '') : w))
);

// Share of the shorter text's words that also appear in the other one (0 to 1).
const similarity = (a, b) => {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared += 1;
  // one shared word is not enough unless a text has only one word
  if (shared < Math.min(2, x.size, y.size)) return 0;
  return shared / Math.min(x.size, y.size);
};

// Same category, within 150 m and 7 days, and similar text.
const isDuplicate = (candidate, report, now = Date.now()) =>
  candidate.category === report.category
  && now - new Date(candidate.createdAt).getTime() <= DUPLICATE.days * 24 * 60 * 60 * 1000
  && getDistanceKm(report.latitude, report.longitude, candidate.location.latitude, candidate.location.longitude) * 1000
    <= DUPLICATE.meters
  && similarity(candidate.description, report.description) >= DUPLICATE.similarity;

module.exports = { detectSensitive, redact, similarity, isDuplicate, DUPLICATE };
