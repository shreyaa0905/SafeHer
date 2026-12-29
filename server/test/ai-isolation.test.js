const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// Emergency features must keep working when the AI is down, slow or removed.
// This follows every local require() from each emergency module, through all the
// files they load, and fails if any path reaches AI code or a Gemini SDK.

const ROOT = path.join(__dirname, '..');

const EMERGENCY_MODULES = [
  'services/sosService.js', 'services/journeyService.js', 'services/scheduler.js',
  'services/secretService.js', 'config/smsService.js', 'services/realtime.js', 'socket.js',
  'middleware/authMiddleware.js', 'utils/token.js',
  'controllers/sosController.js', 'controllers/journeyController.js', 'controllers/authController.js',
  'controllers/settingsController.js', 'controllers/contactController.js',
  'routes/sosRoutes.js', 'routes/journeyRoutes.js', 'routes/authRoutes.js',
  'routes/settingsRoutes.js', 'routes/contactRoutes.js',
  'models/Incident.js', 'models/Journey.js', 'models/User.js'
];

const AI_FILES = ['services/aiService.js', 'services/geminiClient.js', 'services/aiBudget.js', 'models/AiUsage.js',
  'services/ragService.js', 'services/citationCheck.js', 'services/kbChunker.js',
  'models/KnowledgeChunk.js', 'models/KnowledgeDocument.js', 'services/reportIntelligence.js']
  .map((f) => path.join(ROOT, f));
// Forward slashes on every system, so messages and expectations match on Windows and Linux
const rel = (file) => path.relative(ROOT, file).split(path.sep).join('/');
const AI_PACKAGES = /^@google\/(genai|generative-ai)(\/|$)/;

const requiresOf = (file) => {
  const source = fs.readFileSync(file, 'utf8');
  return [...source.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]);
};

// Returns the chain of files that leads to AI code, or null.
const findAiPath = (start) => {
  const seen = new Set();
  const walk = (file, trail) => {
    if (seen.has(file)) return null;
    seen.add(file);
    for (const spec of requiresOf(file)) {
      if (AI_PACKAGES.test(spec)) return [...trail, spec];
      if (!spec.startsWith('.')) continue;
      const target = require.resolve(path.resolve(path.dirname(file), spec));
      if (AI_FILES.includes(target)) return [...trail, rel(target)];
      const found = walk(target, [...trail, rel(target)]);
      if (found) return found;
    }
    return null;
  };
  return walk(path.join(ROOT, start), [start]);
};

test('every emergency module exists (a rename must update this test)', () => {
  for (const file of EMERGENCY_MODULES) assert.ok(fs.existsSync(path.join(ROOT, file)), file);
  for (const file of AI_FILES) assert.ok(fs.existsSync(file), file);
});

test('no emergency module imports AI code, directly or indirectly', () => {
  for (const file of EMERGENCY_MODULES) {
    assert.equal(findAiPath(file), null, `${file} reaches AI code via: ${findAiPath(file)?.join(' -> ')}`);
  }
});

test('the check really finds AI imports', () => {
  assert.ok(findAiPath('controllers/chatController.js'));
  assert.deepEqual(findAiPath('services/ragService.js').slice(-1), ['models/KnowledgeChunk.js']);
  assert.ok(findAiPath('services/aiService.js'));
});

test('only geminiClient.js loads the Gemini SDK', () => {
  const offenders = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', 'test'].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.name.endsWith('.js') && requiresOf(full).some((s) => AI_PACKAGES.test(s))) offenders.push(rel(full));
    }
  };
  visit(ROOT);
  assert.deepEqual(offenders, ['services/geminiClient.js']);
});
