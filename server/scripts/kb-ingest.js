// npm run kb:ingest [-- --dry-run]
// Reads knowledge/sources/*.md, chunks them by heading, embeds new or changed
// chunks with Gemini (RETRIEVAL_DOCUMENT, up to 100 per request) and writes
// knowledge_documents and knowledge_chunks in the DEV database only.
// --dry-run: checks and chunks the files, no database and no Gemini calls.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { parseFrontMatter, validateMeta, chunkDocument, sha256, CHUNKER_VERSION } = require('../services/kbChunker');
const gemini = require('../services/geminiClient');
const { connectDev, describeError } = require('./kbDevDb');

const SOURCES = path.join(__dirname, '..', 'knowledge', 'sources');

const loadSources = (dir = SOURCES) => {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  const docs = [];
  const problems = [];
  for (const file of files) {
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    try {
      const parsed = parseFrontMatter(raw);
      const issues = validateMeta(parsed.meta);
      if (issues.length) { problems.push(`${file}: ${issues.join(', ')}`); continue; }
      const chunks = chunkDocument(parsed);
      if (!chunks.length) { problems.push(`${file}: no text`); continue; }
      // line endings are normalised so a CRLF checkout does not count as a change
      const contentHash = sha256(`${CHUNKER_VERSION}\n${raw.replace(/\r\n/g, '\n')}`);
      docs.push({ slug: file.replace(/\.md$/, ''), meta: parsed.meta, contentHash, chunks });
    } catch (error) {
      problems.push(`${file}: ${error.message}`);
    }
  }
  return { docs, problems };
};

const main = async () => {
  const dryRun = process.argv.includes('--dry-run');
  const { docs, problems } = loadSources();
  if (problems.length) {
    problems.forEach((p) => console.log(`PROBLEM ${p}`));
    process.exitCode = 1;
    return;
  }
  const chunkTotal = docs.reduce((n, d) => n + d.chunks.length, 0);
  console.log(`${docs.length} documents, ${chunkTotal} chunks in knowledge/sources`);
  if (dryRun) return;

  const { model, dimensions } = gemini.embeddingConfig();
  const conn = await connectDev();
  try {
    console.log(`Connected to the development database ${conn.db.databaseName}`);
    const Doc = conn.model('KnowledgeDocument', require('../models/KnowledgeDocument').schema);
    const Chunk = conn.model('KnowledgeChunk', require('../models/KnowledgeChunk').schema);
    await Doc.createIndexes();
    await Chunk.createIndexes();

    const existing = new Map((await Doc.find({}).lean()).map((d) => [d.slug, d]));
    const changed = docs.filter((d) => {
      const old = existing.get(d.slug);
      return !old || old.contentHash !== d.contentHash || old.embeddingModel !== model
        || old.embeddingDim !== dimensions || old.chunkCount !== d.chunks.length;
    });
    const pending = changed.flatMap((d) => d.chunks.map((c) => ({ doc: d, chunk: c })));
    console.log(`${changed.length} documents new or changed, ${pending.length} chunks to embed with ${model} (${dimensions} dimensions)`);

    let requests = 0;
    for (let i = 0; i < pending.length; i += gemini.MAX_BATCH) {
      const batch = pending.slice(i, i + gemini.MAX_BATCH);
      const { vectors } = await gemini.embed({ texts: batch.map((p) => p.chunk.text), taskType: 'RETRIEVAL_DOCUMENT', timeoutMs: 60000 });
      batch.forEach((p, j) => { p.chunk.embedding = vectors[j]; });
      requests += 1;
    }

    for (const d of changed) {
      const m = d.meta;
      const doc = await Doc.findOneAndUpdate({ slug: d.slug }, {
        slug: d.slug, title: m.title, url: m.url, publisher: m.publisher, checkedAt: new Date(m.checkedAt),
        license: m.license, topic: m.topic, region: m.region, language: m.language,
        contentHash: d.contentHash, embeddingModel: model, embeddingDim: dimensions,
        chunkCount: d.chunks.length, updatedAt: new Date()
      }, { upsert: true, returnDocument: 'after' });
      await Chunk.deleteMany({ docId: doc._id });
      await Chunk.insertMany(d.chunks.map((c) => ({
        docId: doc._id, slug: d.slug, chunkIndex: c.chunkIndex, title: m.title, section: c.section,
        header: c.header, text: c.text, url: m.url, publisher: m.publisher, checkedAt: new Date(m.checkedAt),
        topic: m.topic, region: m.region, language: m.language, contentHash: c.contentHash,
        embedding: c.embedding, embeddingModel: model, embeddingDim: dimensions
      })));
    }

    // a source file that was deleted is removed from the knowledge base too
    const keep = new Set(docs.map((d) => d.slug));
    const gone = [...existing.values()].filter((d) => !keep.has(d.slug));
    for (const d of gone) {
      await Chunk.deleteMany({ docId: d._id });
      await Doc.deleteOne({ _id: d._id });
    }

    const [docCount, chunkCount] = await Promise.all([Doc.countDocuments(), Chunk.countDocuments()]);
    console.log(`Done: ${requests} embedding request(s), ${gone.length} removed. The knowledge base now has ${docCount} documents and ${chunkCount} chunks.`);
  } finally {
    await conn.close();
  }
};

if (require.main === module) {
  main().catch((error) => { console.log(`FAILED ${describeError(error)}`); process.exitCode = 1; });
}

module.exports = { loadSources };
