const mongoose = require('mongoose');

// One curated source file from knowledge/sources. Written only by scripts/kb-ingest.js.
// autoIndex is off: indexes are created by the scripts on the dev database, never on app start.
const knowledgeDocumentSchema = new mongoose.Schema({
  slug: { type: String, required: true },
  title: { type: String, required: true },
  url: { type: String, required: true },
  publisher: String,
  checkedAt: Date,
  license: String,
  topic: String,
  region: String,
  language: String,
  contentHash: { type: String, required: true },
  embeddingModel: String,
  embeddingDim: Number,
  chunkCount: Number,
  updatedAt: { type: Date, default: Date.now }
}, { collection: 'knowledge_documents', autoIndex: false });

knowledgeDocumentSchema.index({ slug: 1 }, { unique: true });

module.exports = mongoose.model('KnowledgeDocument', knowledgeDocumentSchema);
