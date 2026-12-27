const crypto = require('crypto');

// Turns a knowledge-base source file (front matter + Markdown) into chunks for
// embedding. Pure functions only: no database, no network. Used by
// scripts/kb-ingest.js and by the tests.

const REQUIRED = ['title', 'url', 'publisher', 'checkedAt', 'license', 'topic', 'region', 'language'];
const LIMITS = { max: 2000, min: 400, overlap: 300 }; // characters; overlap is about 15% of max
// Bump when chunking changes, so kb:ingest rebuilds chunks of unchanged files too.
const CHUNKER_VERSION = '2';

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

// A deliberately small YAML subset: one "key: value" per line, values optionally quoted.
const parseFrontMatter = (raw) => {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!match) throw new Error('missing front matter (the file must start with ---)');
  const meta = {};
  for (const line of match[1].split('\n')) {
    if (!line.trim()) continue;
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) throw new Error(`front matter line not understood: ${line.slice(0, 60)}`);
    let value = kv[2].trim();
    if (/^".*"$/.test(value)) value = value.slice(1, -1).replace(/\\"/g, '"');
    else if (/^'.*'$/.test(value)) value = value.slice(1, -1);
    meta[kv[1]] = value;
  }
  return { meta, body: match[2] };
};

// Returns a list of problems; empty means the source is usable.
const validateMeta = (meta) => {
  const problems = REQUIRED.filter((key) => !meta[key]).map((key) => `missing "${key}"`);
  if (meta.url && !/^https:\/\/[^\s]+$/.test(meta.url)) problems.push('url must start with https://');
  if (meta.checkedAt && !/^\d{4}-\d{2}-\d{2}$/.test(meta.checkedAt)) problems.push('checkedAt must be YYYY-MM-DD');
  if (meta.checkedAt && Number.isNaN(Date.parse(meta.checkedAt))) problems.push('checkedAt is not a real date');
  return problems;
};

// Splits the body into sections, each with its heading path (## and ###).
// The single # heading is the document title and is not repeated in the path.
const splitSections = (body) => {
  const sections = [];
  let path = [];
  let lines = [];
  const flush = () => {
    const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (text) sections.push({ path: [...path], text });
    lines = [];
  };
  for (const line of body.split('\n')) {
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      flush();
      const level = heading[1].length;
      if (level === 1) path = [];
      else if (level === 2) path = [heading[2]];
      else path = [path[0] || '', heading[2]].filter(Boolean);
      continue;
    }
    lines.push(line);
  }
  flush();
  return sections;
};

// Splits text that is too long into windows of at most max characters, cutting
// between paragraphs (or sentences when one paragraph is too long). Each window
// after the first starts with the end of the previous one, so a fact that falls
// on a boundary is still found.
const splitLong = (text, { max, overlap }) => {
  const pieces = [];
  for (const paragraph of text.split(/\n\n+/)) {
    if (paragraph.length <= max) { pieces.push(paragraph); continue; }
    let current = '';
    for (const sentence of paragraph.match(/[^.!?]+[.!?]*\s*/g) || [paragraph]) {
      if (current && (current + sentence).length > max) { pieces.push(current.trim()); current = ''; }
      current += sentence;
    }
    if (current.trim()) pieces.push(current.trim());
  }
  const windows = [];
  let current = [];
  const size = (parts) => parts.join('\n\n').length;
  for (const piece of pieces) {
    if (current.length && size([...current, piece]) > max) {
      windows.push(current.join('\n\n'));
      // carry over trailing pieces up to the overlap budget
      const carry = [];
      for (let i = current.length - 1; i >= 0 && size([current[i], ...carry]) <= overlap; i -= 1) carry.unshift(current[i]);
      current = size([...carry, piece]) <= max ? carry : [];
    }
    current.push(piece);
  }
  if (current.length) windows.push(current.join('\n\n'));
  return windows;
};

const headerFor = (title, path) => [title, ...path].filter(Boolean).join(' > ');

// Chunks one parsed source. Sections under the same ## heading are merged while
// they fit; a small section is also merged into the next one. Every chunk starts
// with "Title > Section > Subsection" so it makes sense on its own.
const chunkDocument = ({ meta, body }, limits = LIMITS) => {
  const groups = [];
  for (const section of splitSections(body)) {
    const last = groups.at(-1);
    const sameParent = Boolean(last) && last.path[0] === section.path[0];
    // a merged section keeps its own heading as the first line of its text
    const label = sameParent ? section.path[1] : section.path.join(' > ');
    const rendered = label ? `${label}\n${section.text}` : section.text;
    const fits = Boolean(last) && last.text.length + rendered.length + 2 <= limits.max;
    if (fits && (sameParent || last.text.length < limits.min)) {
      last.text += `\n\n${rendered}`;
      if (!sameParent) last.labels.push(section.path.join(' > '));
    } else {
      groups.push({ path: section.path, text: section.text, labels: [section.path.join(' > ')] });
    }
  }
  const chunks = [];
  for (const group of groups) {
    const header = headerFor(meta.title, group.path);
    for (const piece of splitLong(group.text, limits)) {
      const text = `${header}\n\n${piece}`;
      // section lists every heading merged into the chunk, so a citation names them all
      const section = group.labels.filter(Boolean).join(' / ');
      chunks.push({ chunkIndex: chunks.length, section, header, text, contentHash: sha256(text) });
    }
  }
  return chunks;
};

module.exports = { REQUIRED, LIMITS, CHUNKER_VERSION, sha256, parseFrontMatter, validateMeta, splitSections, splitLong, chunkDocument };
