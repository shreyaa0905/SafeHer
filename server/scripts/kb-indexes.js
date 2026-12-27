// npm run kb:indexes [-- --wait]
// Creates the two Atlas search indexes on knowledge_chunks in the DEV database only:
//   kb_vector  vector search on the embeddings
//   kb_text    keyword search (Atlas Search, English analyzer) on text, title and header
// That is 2 of the 3 search indexes a free cluster allows. Never drops or changes an
// existing index; if one does not match, it says so and stops.
// --wait: wait until both can be queried.
require('dotenv').config({ quiet: true });
const gemini = require('../services/geminiClient');
const { connectDev, describeError } = require('./kbDevDb');

const NAME = 'kb_vector';
const TEXT_NAME = 'kb_text';

const definition = (dimensions) => ({
  fields: [
    { type: 'vector', path: 'embedding', numDimensions: dimensions, similarity: 'cosine' },
    { type: 'filter', path: 'embeddingModel' },
    { type: 'filter', path: 'embeddingDim' },
    { type: 'filter', path: 'topic' },
    { type: 'filter', path: 'region' },
    { type: 'filter', path: 'language' }
  ]
});

const textDefinition = () => ({
  mappings: {
    dynamic: false,
    fields: {
      text: { type: 'string', analyzer: 'lucene.english' },
      title: { type: 'string', analyzer: 'lucene.english' },
      header: { type: 'string', analyzer: 'lucene.english' }
    }
  }
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Returns false (and explains) when an existing index does not match what is wanted.
const matches = (found, dimensions) => {
  if (found.name === NAME) {
    const vector = (found.latestDefinition?.fields || []).find((f) => f.type === 'vector');
    if (vector?.numDimensions === dimensions) return true;
    console.log(`PROBLEM ${NAME} exists with ${vector?.numDimensions} dimensions, but EMBED_DIMENSIONS is ${dimensions}.`);
    return false;
  }
  const fields = Object.keys(found.latestDefinition?.mappings?.fields || {});
  if (['text', 'title', 'header'].every((f) => fields.includes(f))) return true;
  console.log(`PROBLEM ${TEXT_NAME} exists but does not index text, title and header.`);
  return false;
};

const main = async () => {
  const { dimensions } = gemini.embeddingConfig();
  const conn = await connectDev();
  try {
    console.log(`Connected to the development database ${conn.db.databaseName}`);
    const names = (await conn.db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
    if (!names.includes('knowledge_chunks')) await conn.db.createCollection('knowledge_chunks');
    const collection = conn.db.collection('knowledge_chunks');
    const existing = await collection.listSearchIndexes().toArray();

    const wanted = [
      { name: NAME, type: 'vectorSearch', definition: definition(dimensions), label: `${dimensions} dimensions, cosine` },
      { name: TEXT_NAME, type: 'search', definition: textDefinition(), label: 'keyword, English analyzer' }
    ];
    for (const index of wanted) {
      const found = existing.find((i) => i.name === index.name);
      if (found) {
        if (!matches(found, dimensions)) {
          console.log('Not changing it: drop it in Atlas first if that is intended.');
          process.exitCode = 1;
          return;
        }
        console.log(`${index.name} already exists (status ${found.status}, queryable: ${Boolean(found.queryable)}).`);
        continue;
      }
      try {
        await collection.createSearchIndex({ name: index.name, type: index.type, definition: index.definition });
        console.log(`Created ${index.name} (${index.label}). Atlas builds it in the background.`);
      } catch (error) {
        if (error.code === 13 || /not authorized|unauthorized/i.test(error.message)) {
          console.log('PROBLEM your database user is not allowed to create search indexes. In Atlas give it a role that includes createSearchIndexes on safeher_dev (for example dbAdmin), or create the index in the Atlas UI.');
          process.exitCode = 1;
          return;
        }
        throw error;
      }
    }

    if (process.argv.includes('--wait')) {
      for (let i = 0; i < 60; i += 1) {
        const all = await collection.listSearchIndexes().toArray();
        const ready = wanted.every((w) => all.find((a) => a.name === w.name)?.queryable);
        if (ready) { console.log(`${NAME} and ${TEXT_NAME} are ready.`); return; }
        await sleep(5000);
      }
      console.log('Still building after 5 minutes; check again later.');
    }
  } finally {
    await conn.close();
  }
};

if (require.main === module) {
  main().catch((error) => { console.log(`FAILED ${describeError(error)}`); process.exitCode = 1; });
}

module.exports = { definition, textDefinition, NAME, TEXT_NAME };
