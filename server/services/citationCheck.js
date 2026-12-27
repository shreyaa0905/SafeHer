// Checks the [S#] citations in an AI answer against the sources it was given.
// Pure function: no database, no network.
//
// - [S2], [S1, S3] and [S1][S3] forms are understood.
// - A citation to a source that was not retrieved is removed from the text.
// - An answer with no valid citation left, or that says NOT_IN_SOURCES, is refused.

const NOT_FOUND_MARK = 'NOT_IN_SOURCES';
const GROUP = /\[\s*(S\s*\d+(?:\s*[,;]\s*S?\s*\d+)*)\s*\]/gi;

const citationCheck = (answer, sources) => {
  const text = String(answer || '');
  if (!text.trim() || text.includes(NOT_FOUND_MARK)) return { ok: false, reason: 'not_found', text: '', citations: [] };
  const used = new Set();
  let invalid = 0;
  const cleaned = text.replace(GROUP, (_, inner) => {
    const numbers = inner.split(/[,;]/).map((part) => Number(part.replace(/[^\d]/g, '')));
    const valid = numbers.filter((n) => Number.isInteger(n) && n >= 1 && n <= sources.length);
    invalid += numbers.length - valid.length;
    valid.forEach((n) => used.add(n));
    return [...new Set(valid)].map((n) => `[S${n}]`).join('');
  })
    .replace(/[ \t]+([.,;:!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  if (!used.size) return { ok: false, reason: 'no_valid_citation', text: '', citations: [], invalid };
  const citations = [...used].sort((a, b) => a - b).map((n) => {
    const s = sources[n - 1];
    return { id: `S${n}`, title: s.title, url: s.url, section: s.section || '', publisher: s.publisher || '' };
  });
  return { ok: true, text: cleaned, citations, invalid };
};

module.exports = { citationCheck, NOT_FOUND_MARK };
