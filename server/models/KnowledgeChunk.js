const mongoose = require('mongoose');

// A searchable piece of a knowledge document, with its embedding. The model name and
// dimension are stored with every chunk, so a query embedded with a different model
// never matches (ragService filters on both). The Atlas vector index "kb_vector" on
// this collection is created by scripts/kb-indexes.js, never on app start.
const knowledgeChunkSchema = new mongoose.Schema({
  docId: { type: mongoose.Schema.Types.ObjectId, ref: 'KnowledgeDocument', required: true },
  slug: { type: String, required: true },
  chunkIndex: { type: Number, required: true },
  title: { type: String, required: true },
  section: String,
  header: String,
  text: { type: String, required: true },
  url: { type: String, required: true },
  publisher: String,
  checkedAt: Date,
  topic: String,
  region: String,
  language: String,
  contentHash: String,
  embedding: { type: [Number], required: true },
  embeddingModel: { type: String, required: true },
  embeddingDim: { type: Number, required: true }
}, { collection: 'knowledge_chunks', autoIndex: false });

knowledgeChunkSchema.index({ docId: 1, chunkIndex: 1 }, { unique: true });

module.exports = mongoose.model('KnowledgeChunk', knowledgeChunkSchema);
