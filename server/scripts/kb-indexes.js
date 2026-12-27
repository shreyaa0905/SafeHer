// npm run kb:indexes [-- --wait]
// Creates the ONE Atlas Vector Search index ("kb_vector") on knowledge_chunks in the
// DEV database only. Never drops or changes an existing index; if the existing one
// does not match, it says so and stops. --wait: wait until the index can be queried.
require('dotenv').config({ quiet: true });
const gemini = require('../services/geminiClient');
const { connectDev, describeError } = require('./kbDevDb');

const NAME = 'kb_vector';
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const main = async () => {
  const { dimensions } = gemini.embeddingConfig();
  const conn = await connectDev();
  try {
    console.log(`Connected to the development database ${conn.db.databaseName}`);
    const names = (await conn.db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
    if (!names.includes('knowledge_chunks')) await conn.db.createCollection('knowledge_chunks');
    const collection = conn.db.collection('knowledge_chunks');

    const found = (await collection.listSearchIndexes().toArray()).find((i) => i.name === NAME);
    if (found) {
      const vector = (found.latestDefinition?.fields || []).find((f) => f.type === 'vector');
      if (vector?.numDimensions !== dimensions) {
        console.log(`PROBLEM ${NAME} exists with ${vector?.numDimensions} dimensions, but EMBED_DIMENSIONS is ${dimensions}. Not changing it: drop it in Atlas first if that is intended.`);
        process.exitCode = 1;
        return;
      }
      console.log(`${NAME} already exists (status ${found.status}, queryable: ${Boolean(found.queryable)}). Nothing to do.`);
    } else {
      try {
        await collection.createSearchIndex({ name: NAME, type: 'vectorSearch', definition: definition(dimensions) });
        console.log(`Created ${NAME} (${dimensions} dimensions, cosine). Atlas builds it in the background.`);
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
        const index = (await collection.listSearchIndexes(NAME).toArray())[0];
        if (index?.queryable) { console.log(`${NAME} is ready (status ${index.status}).`); return; }
        await sleep(5000);
      }
      console.log(`${NAME} is still building after 5 minutes; check again later.`);
    }
  } finally {
    await conn.close();
  }
};

if (require.main === module) {
  main().catch((error) => { console.log(`FAILED ${describeError(error)}`); process.exitCode = 1; });
}

module.exports = { definition, NAME };
