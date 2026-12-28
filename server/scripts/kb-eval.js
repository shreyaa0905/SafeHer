// npm run kb:eval [-- --generate=hybrid+prev] [--min=0.78]
// Measures retrieval on knowledge/eval/questions.json against the DEV database only.
//
// Retrieval (no generation): every configuration below is compared in one run.
//   top-3 hit rate  an expected source is among the first 3 chunks (answerable questions)
//   MRR@5           1 / rank of the first chunk from an expected source (0 if not in the top 5)
//   refusal acc.    the score gate answers the answerable questions and refuses the others
// The questions are embedded once (one batched request) and cached in the system temp
// folder, so later runs make no Gemini calls.
//
// --generate=<config>: also asks Gemini for answers with that configuration (one call
// per question that passes the gate) and reports citation validity: the share of [S#]
// citations that point to a source that was given, and how many cite an expected source.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const gemini = require('../services/geminiClient');
const rag = require('../services/ragService');
const ai = require('../services/aiService');
const { citationCheck } = require('../services/citationCheck');
const { connectDefaultDev, describeError } = require('./kbDevDb');

const QUESTIONS = path.join(__dirname, '..', 'knowledge', 'eval', 'questions.json');
const CACHE = path.join(os.tmpdir(), 'safeher-kb-eval-embeddings.json');
const CONFIGS = {
  vector: { mode: 'vector', withPrevious: false },
  'vector+prev': { mode: 'vector', withPrevious: true },
  hybrid: { mode: 'hybrid', withPrevious: false },
  'hybrid+prev': { mode: 'hybrid', withPrevious: true }
};
const THRESHOLDS = Array.from({ length: 33 }, (_, i) => Math.round((0.70 + i * 0.005) * 1000) / 1000);

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

// Embeds every distinct query text once; cached by model, size and text.
const embedAll = async (texts) => {
  const { model, dimensions } = gemini.embeddingConfig();
  const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {};
  const key = (t) => `${model}:${dimensions}:${crypto.createHash('sha256').update(t).digest('hex')}`;
  const missing = [...new Set(texts)].filter((t) => !cache[key(t)]);
  let requests = 0;
  for (let i = 0; i < missing.length; i += gemini.MAX_BATCH) {
    const batch = missing.slice(i, i + gemini.MAX_BATCH);
    const { vectors } = await gemini.embed({ texts: batch, taskType: 'RETRIEVAL_QUERY', timeoutMs: 60000 });
    batch.forEach((t, j) => { cache[key(t)] = vectors[j]; });
    requests += 1;
  }
  if (requests) fs.writeFileSync(CACHE, JSON.stringify(cache));
  return { vectorOf: (t) => cache[key(t)], model, dimensions, requests };
};

const rankOf = (ranked, expected) => {
  const i = ranked.slice(0, 5).findIndex((h) => expected.includes(h.slug));
  return i === -1 ? null : i + 1;
};

// Best threshold: highest refusal accuracy; ties broken by the middle of the best range.
const sweep = (rows) => {
  const table = THRESHOLDS.map((t) => ({
    t, acc: mean(rows.map((r) => (r.item.answerable ? r.best >= t : r.best < t) ? 1 : 0))
  }));
  const top = Math.max(...table.map((x) => x.acc));
  const best = table.filter((x) => x.acc === top);
  return { table, top, chosen: best[Math.floor((best.length - 1) / 2)].t, range: [best[0].t, best.at(-1).t] };
};

const evaluate = async (items, embeddings, config) => {
  const rows = [];
  for (const item of items) {
    const text = rag.queryText(item.question, item.history || [], config.withPrevious);
    const { ranked, best } = await rag.search({
      text, vector: embeddings.vectorOf(text), model: embeddings.model, dimensions: embeddings.dimensions, mode: config.mode
    });
    rows.push({ item, text, ranked, best, rank: rankOf(ranked, item.expected) });
  }
  const answerable = rows.filter((r) => r.item.answerable);
  return {
    rows,
    hit3: mean(answerable.map((r) => (r.rank && r.rank <= 3 ? 1 : 0))),
    mrr: mean(answerable.map((r) => (r.rank ? 1 / r.rank : 0))),
    byKind: Object.fromEntries(['standalone', 'hinglish', 'follow-up'].map((kind) => {
      const sub = answerable.filter((r) => r.item.kind === kind);
      return [kind, { n: sub.length, hit3: mean(sub.map((r) => (r.rank && r.rank <= 3 ? 1 : 0))) }];
    })),
    sweep: sweep(rows)
  };
};

const RAW_CITE = /\[\s*(S\s*\d+(?:\s*[,;]\s*S?\s*\d+)*)\s*\]/gi;

const generate = async (result, threshold) => {
  const out = [];
  for (const r of result.rows) {
    if (r.best < threshold) { out.push({ r, refused: true, gate: true }); continue; }
    const sources = r.ranked.slice(0, 5);
    const past = (r.item.history || []).map((m) => ({ role: m.role, content: m.content }));
    let raw = '';
    try {
      raw = await ai.complete({ systemInstruction: rag.SYSTEM_PROMPT, history: past, message: rag.buildPrompt(r.item.question, sources) });
    } catch (error) {
      out.push({ r, error: describeError(error) });
      continue;
    }
    const numbers = [...raw.matchAll(RAW_CITE)].flatMap((m) => m[1].split(/[,;]/).map((p) => Number(p.replace(/[^\d]/g, ''))));
    const checked = citationCheck(raw, sources);
    const cited = checked.ok ? checked.citations.map((c) => sources[Number(c.id.slice(1)) - 1].slug) : [];
    out.push({
      r, refused: !checked.ok, raw: numbers.length, valid: numbers.filter((n) => n >= 1 && n <= sources.length).length,
      cited, relevant: cited.filter((s) => r.item.expected.includes(s)).length
    });
  }
  const answerable = out.filter((o) => o.r.item.answerable);
  const others = out.filter((o) => !o.r.item.answerable);
  const raw = out.reduce((n, o) => n + (o.raw || 0), 0);
  const valid = out.reduce((n, o) => n + (o.valid || 0), 0);
  const cited = answerable.reduce((n, o) => n + (o.cited?.length || 0), 0);
  const relevant = answerable.reduce((n, o) => n + (o.relevant || 0), 0);
  return {
    out,
    answered: mean(answerable.map((o) => (o.refused === false ? 1 : 0))),
    refusedCorrectly: mean(others.map((o) => (o.refused || o.error ? 1 : 0))),
    endToEnd: mean(out.map((o) => (o.r.item.answerable ? (o.refused === false ? 1 : 0) : (o.refused || o.error ? 1 : 0)))),
    validity: raw ? valid / raw : 1,
    relevance: cited ? relevant / cited : 0,
    errors: out.filter((o) => o.error).length,
    calls: out.filter((o) => !o.gate).length
  };
};

const main = async () => {
  const { items } = JSON.parse(fs.readFileSync(QUESTIONS, 'utf8'));
  const texts = items.flatMap((i) => [rag.queryText(i.question, i.history || [], false), rag.queryText(i.question, i.history || [], true)]);
  const embeddings = await embedAll(texts);
  await connectDefaultDev();
  try {
    console.log(`${items.length} questions (${items.filter((i) => i.answerable).length} answerable). Embedding requests this run: ${embeddings.requests}.`);
    const fixed = Number(arg('min')) || rag.minScore();
    const results = {};
    console.log(`\n| Configuration | Top-3 hit | MRR@5 | Standalone | Hinglish | Follow-up | Refusal acc. at ${fixed} | Best threshold (acc.) |`);
    console.log('|---|---|---|---|---|---|---|---|');
    for (const [name, config] of Object.entries(CONFIGS)) {
      const res = await evaluate(items, embeddings, config);
      results[name] = res;
      const atFixed = mean(res.rows.map((r) => (r.item.answerable ? r.best >= fixed : r.best < fixed) ? 1 : 0));
      const k = res.byKind;
      console.log(`| ${name} | ${pct(res.hit3)} | ${res.mrr.toFixed(3)} | ${pct(k.standalone.hit3)} | ${pct(k.hinglish.hit3)} | ${pct(k['follow-up'].hit3)} | ${pct(atFixed)} | ${res.sweep.chosen} (${pct(res.sweep.top)}; range ${res.sweep.range.join('–')}) |`);
    }

    const detail = results[arg('detail') || 'hybrid+prev'];
    console.log(`\nPer question (${arg('detail') || 'hybrid+prev'}): rank of the first expected source, best vector score, top 3 sources`);
    for (const r of detail.rows) {
      console.log(`${r.item.id} ${r.item.kind.padEnd(10)} rank ${String(r.rank ?? '-').padEnd(2)} best ${r.best.toFixed(3)}  ${r.ranked.slice(0, 3).map((h) => h.slug).join(', ')}`);
    }

    const target = arg('generate');
    if (target) {
      if (!CONFIGS[target]) throw new Error(`unknown configuration ${target}`);
      const threshold = Number(arg('min')) || results[target].sweep.chosen;
      const g = await generate(results[target], threshold);
      console.log(`\nGeneration with ${target}, threshold ${threshold} (${g.calls} Gemini answer calls, ${g.errors} errors)`);
      console.log('| Answered (answerable) | Refused (should refuse) | End-to-end correct | Citation validity | Citations to an expected source |');
      console.log('|---|---|---|---|---|');
      console.log(`| ${pct(g.answered)} | ${pct(g.refusedCorrectly)} | ${pct(g.endToEnd)} | ${pct(g.validity)} | ${pct(g.relevance)} |`);
      for (const o of g.out) {
        const state = o.error ? `ERROR ${o.error}` : o.gate ? 'refused by the score gate' : o.refused ? 'refused (no valid citation)' : `answered, cites ${o.cited.join(', ')}`;
        console.log(`${o.r.item.id} ${o.r.item.answerable ? 'answerable' : 'refuse    '} ${state}`);
      }
    }
  } finally {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  main().catch((error) => { console.log(`FAILED ${describeError(error)}`); process.exitCode = 1; });
}

module.exports = { rankOf, sweep, CONFIGS };
