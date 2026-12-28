const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const t = require('./helpers'); // installs the Gemini stub; no database needed here
const { parseFrontMatter, validateMeta, splitSections, splitLong, chunkDocument, REQUIRED } = require('../services/kbChunker');
const { loadSources } = require('../scripts/kb-ingest');
const { checkDevTarget, databaseName } = require('../scripts/kbDevDb');
const { definition, textDefinition } = require('../scripts/kb-indexes');
const { rankOf, sweep, CONFIGS } = require('../scripts/kb-eval');
const gemini = require('../services/geminiClient');

const SOURCES = path.join(__dirname, '..', 'knowledge', 'sources');

test('every knowledge source has complete front matter and chunks cleanly', () => {
  const { docs, problems } = loadSources();
  assert.deepEqual(problems, []);
  assert.ok(docs.length >= 20, `expected at least 20 sources, found ${docs.length}`);
  for (const doc of docs) {
    for (const key of REQUIRED) assert.ok(doc.meta[key], `${doc.slug}: ${key}`);
    assert.match(doc.meta.url, /^https:\/\/[a-z0-9.-]+\.(gov\.in|nic\.in)\//, `${doc.slug}: official .gov.in or .nic.in URL`);
    assert.ok(doc.chunks.every((c) => c.text.length <= 2200), `${doc.slug}: chunk too long`);
    assert.ok(doc.chunks.every((c) => c.text.startsWith(doc.meta.title)), `${doc.slug}: chunk header`);
  }
});

test('the files are copies of nothing secret: no keys, connection strings or phone numbers of people', () => {
  for (const file of fs.readdirSync(SOURCES)) {
    const text = fs.readFileSync(path.join(SOURCES, file), 'utf8');
    assert.doesNotMatch(text, /mongodb(\+srv)?:\/\/|AIza[0-9A-Za-z_-]{20,}|\+91\s?\d{10}/, file);
  }
});

test('front matter is parsed, and missing or bad fields are reported', () => {
  const { meta, body } = parseFrontMatter('---\ntitle: "A: title"\nurl: https://x.gov.in/a\n---\n# A\n\ntext');
  assert.deepEqual(meta, { title: 'A: title', url: 'https://x.gov.in/a' });
  assert.match(body, /text/);
  assert.throws(() => parseFrontMatter('# no front matter'), /front matter/);
  const problems = validateMeta({ title: 'x', url: 'http://x', checkedAt: '27-12-2026' });
  assert.ok(problems.includes('url must start with https://'));
  assert.ok(problems.includes('checkedAt must be YYYY-MM-DD'));
  assert.ok(problems.includes('missing "license"'));
});

test('chunks follow headings and start with "Title > Section > Subsection"', () => {
  const body = '# T\n\nIntro text.\n\n## First\n\nAlpha.\n\n### Deeper\n\nBeta.\n\n## Second\n\nGamma.';
  assert.deepEqual(splitSections(body).map((s) => s.path), [[], ['First'], ['First', 'Deeper'], ['Second']]);
  const chunks = chunkDocument({ meta: { title: 'Doc' }, body }, { max: 2000, min: 0, overlap: 300 });
  assert.deepEqual(chunks.map((c) => c.header), ['Doc', 'Doc > First', 'Doc > Second']);
  assert.match(chunks[1].text, /^Doc > First\n\nAlpha\.\n\nDeeper\nBeta\.$/);
});

test('small sections are merged and long ones are split with overlap', () => {
  const merged = chunkDocument({ meta: { title: 'Doc' }, body: '## A\n\nshort\n\n## B\n\nalso short' }, { max: 2000, min: 400, overlap: 300 });
  assert.equal(merged.length, 1);
  assert.equal(merged[0].section, 'A / B', 'a merged chunk names every heading');
  assert.match(merged[0].text, /short\n\nB\nalso short/);
  const paragraphs = Array.from({ length: 12 }, (_, i) => `Paragraph ${i} ${'x'.repeat(240)}.`);
  const windows = splitLong(paragraphs.join('\n\n'), { max: 1000, overlap: 300 });
  assert.ok(windows.length > 3);
  assert.ok(windows.every((w) => w.length <= 1000));
  for (let i = 1; i < windows.length; i += 1) {
    const lastOfPrevious = windows[i - 1].split('\n\n').at(-1);
    assert.ok(windows[i].startsWith(lastOfPrevious), `window ${i} overlaps the previous one`);
  }
  const giant = splitLong(`${'One sentence here. '.repeat(200)}`, { max: 500, overlap: 100 });
  assert.ok(giant.every((w) => w.length <= 500));
});

test('the kb scripts only accept a _dev database from DEV_MONGO_URI', () => {
  const dev = 'mongodb+srv://u:p%2Fw@cluster0.example.mongodb.net/safeher_dev?retryWrites=true';
  assert.equal(databaseName(dev), 'safeher_dev');
  assert.equal(checkDevTarget({ DEV_MONGO_URI: dev }).ok, true);
  assert.match(checkDevTarget({}).reason, /DEV_MONGO_URI is not set/);
  // MONGO_URI is never used as a fallback
  assert.equal(checkDevTarget({ MONGO_URI: dev }).ok, false);
  assert.match(checkDevTarget({ DEV_MONGO_URI: 'mongodb+srv://u:p@h.example.net/?x=1' }).reason, /no database name/);
  assert.match(checkDevTarget({ DEV_MONGO_URI: 'mongodb+srv://u:p@h.example.net/safeher?x=1' }).reason, /must end in _dev/);
  assert.match(checkDevTarget({ DEV_MONGO_URI: 'mongodb://h:27017/safeher_dev_backup' }).reason, /must end in _dev/);
  assert.match(checkDevTarget({ DEV_MONGO_URI: dev, MONGO_URI: dev, NODE_ENV: 'production' }).reason, /NODE_ENV=production/);
  assert.equal(checkDevTarget({ DEV_MONGO_URI: dev, MONGO_URI: dev, NODE_ENV: 'development' }).ok, true);
});

test('the vector index has one vector field with the model filters', () => {
  const { fields } = definition(768);
  assert.deepEqual(fields.filter((f) => f.type === 'vector'), [{ type: 'vector', path: 'embedding', numDimensions: 768, similarity: 'cosine' }]);
  for (const filter of ['embeddingModel', 'embeddingDim', 'topic', 'region', 'language']) {
    assert.ok(fields.some((f) => f.type === 'filter' && f.path === filter), filter);
  }
});

test('embeddings: model and size from the environment, batched, no SDK retries', async () => {
  assert.deepEqual(gemini.embeddingConfig(), { model: 'gemini-embedding-001', dimensions: 768 });
  process.env.GEMINI_EMBED_MODEL = 'embed-test';
  process.env.EMBED_DIMENSIONS = '256';
  try {
    const { vectors, model, dimensions } = await gemini.embed({ texts: ['a', 'b', 'c'], taskType: 'RETRIEVAL_DOCUMENT' });
    assert.deepEqual([vectors.length, vectors[0].length, model, dimensions], [3, 256, 'embed-test', 256]);
    const call = t.ai.embedCalls.at(-1);
    assert.deepEqual(call.contents, ['a', 'b', 'c']);
    assert.equal(call.config.taskType, 'RETRIEVAL_DOCUMENT');
    assert.equal(call.config.outputDimensionality, 256);
    assert.equal(call.config.httpOptions.retryOptions.attempts, 1);
    assert.equal(call.config.httpOptions.timeout, undefined, 'no server-side deadline');
    assert.ok(call.config.abortSignal instanceof AbortSignal);
    process.env.EMBED_DIMENSIONS = 'abc';
    assert.equal(gemini.embeddingConfig().dimensions, 768);
  } finally {
    delete process.env.GEMINI_EMBED_MODEL;
    delete process.env.EMBED_DIMENSIONS;
  }
  await assert.rejects(gemini.embed({ texts: Array(101).fill('x'), taskType: 'RETRIEVAL_DOCUMENT' }), /1 to 100/);
  t.ai.embed = (texts) => texts.map(() => [1, 2, 3]);
  await assert.rejects(gemini.embed({ texts: ['x'], taskType: 'RETRIEVAL_QUERY' }), /unexpected embedding response/);
  t.ai.embed = null;
});

test('the keyword index covers text, title and header with English stemming', () => {
  const { mappings } = textDefinition();
  assert.equal(mappings.dynamic, false);
  assert.deepEqual(Object.keys(mappings.fields).sort(), ['header', 'text', 'title']);
  assert.ok(Object.values(mappings.fields).every((f) => f.type === 'string' && f.analyzer === 'lucene.english'));
});

test('evaluation metrics: rank of the first expected source and the threshold sweep', () => {
  const ranked = ['x', 'y', 'want', 'want', 'z', 'want'].map((slug) => ({ slug }));
  assert.equal(rankOf(ranked, ['want']), 3);
  assert.equal(rankOf(ranked, ['none']), null);
  assert.equal(rankOf([...Array(5)].map(() => ({ slug: 'x' })).concat({ slug: 'want' }), ['want']), null, 'only the top 5 count');
  const rows = [
    { item: { answerable: true }, best: 0.85 }, { item: { answerable: true }, best: 0.83 },
    { item: { answerable: false }, best: 0.80 }, { item: { answerable: false }, best: 0.75 }
  ];
  const result = sweep(rows);
  assert.equal(result.top, 1);
  assert.deepEqual(result.range, [0.805, 0.83]);
  assert.ok(result.chosen >= 0.805 && result.chosen <= 0.83);
  assert.deepEqual(Object.keys(CONFIGS), ['vector', 'vector+prev', 'hybrid', 'hybrid+prev']);
});

test('the evaluation set is well formed', () => {
  const { items } = require('../knowledge/eval/questions.json');
  const slugs = new Set(fs.readdirSync(SOURCES).map((f) => f.replace(/\.md$/, '')));
  assert.ok(items.length >= 30);
  assert.ok(items.filter((i) => !i.answerable).length >= 5);
  for (const kind of ['hinglish', 'follow-up']) assert.ok(items.some((i) => i.kind === kind), kind);
  assert.equal(new Set(items.map((i) => i.id)).size, items.length, 'unique ids');
  for (const item of items) {
    assert.equal(item.answerable, item.expected.length > 0, item.id);
    for (const slug of item.expected) assert.ok(slugs.has(slug), `${item.id}: ${slug}`);
    if (item.kind === 'follow-up') assert.equal(item.history?.[0]?.role, 'user', item.id);
  }
});
