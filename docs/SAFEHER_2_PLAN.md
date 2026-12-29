# SafeHer 2.0: Architecture Audit and Implementation Plan

Status: **Phase 5 (danger report intelligence) complete on branch `phase-5-report-intelligence`, waiting for approval before Phase 6.** Phases 1 to 4 are merged.
Written 22 Dec 2026 from the code on `main` at `41278a1`.

This plan extends the existing app. It does not rebuild it.

Contents:

1. [Decisions so far](#1-decisions-so-far)
2. [Existing application audit](#2-existing-application-audit)
3. [Change table](#3-change-table)
4. [Architecture options](#4-architecture-options-node-only-vs-node--fastapi)
5. [Target architecture](#5-target-architecture)
6. [Technology decisions](#6-technology-decisions)
7. [File-by-file plan](#7-file-by-file-plan)
8. [Phased roadmap](#8-phased-roadmap)
9. [Phase 1 results: test baseline](#9-phase-1-results-test-baseline)
10. [Phase 1 results: development database](#10-phase-1-results-development-database)
11. [Phase 1 results: knowledge-base source list](#11-phase-1-results-knowledge-base-source-list)
12. [Phase 2 results: AI foundation](#12-phase-2-results-ai-foundation)
13. [Phase 3 results: knowledge base and basic RAG](#13-phase-3-results-knowledge-base-and-basic-rag)
14. [Phase 4 results: evaluation and hybrid search](#14-phase-4-results-evaluation-and-hybrid-search)
15. [Phase 5 results: danger report intelligence](#15-phase-5-results-danger-report-intelligence)
16. [Working rules for all phases](#16-working-rules-for-all-phases)

Marked **(verify)**: claims that depend on a free-tier policy or an outside API, to be checked when the phase that needs them starts.

---

## 1. Decisions so far

| Date | Decision | Reason |
|---|---|---|
| 22 Dec 2026 | **Node-only backend.** No separate Python/FastAPI service. | See section 4. On Render free, a second service would usually be asleep, so the first questions after idle would wait for two cold starts in a row. |
| 22 Dec 2026 | **No uptime pinger.** Render's sleep is an accepted, documented limit. | SafeHer is a portfolio project; Render's shared free instance hours are not spent on keep-alive pings. |
| 22 Dec 2026 | **Emergency features never depend on AI.** | Hard constraint. |
| 22 Dec 2026 | **Development uses a separate free Atlas cluster in its own project.** The production database is never used for development. | Atlas Vector Search needs Atlas; see section 10. |

Budget is ₹0: Render free web service, MongoDB Atlas free cluster, Vercel free, Gemini free tier, Twilio trial. Paid services appear only as optional upgrades.

---

## 2. Existing application audit

### 2.1 Architecture today

```
 Browser (React 19, CRA, Vercel)
   │  REST (axios, Bearer JWT in localStorage)          tel:/sms: links (work offline)
   │  Socket.IO (server → client only, JWT handshake)
   ▼
 Express 5 on Render free ── helmet, CORS allowlist, 20 kB JSON limit, zod validation,
   │                          express-rate-limit (in memory), central error handler
   ├── routes → controllers → services
   │     sosService ──┐   journeyService ──┐   secretService (PIN / password / lockout)
   │                  ├── smsService (Twilio) + delivery polling
   │     scheduler (10 s loop: escalations, dispatch retries, reminders, delivery checks)
   │     aiService (Gemini: main model, then fallback model; text only, no tools)
   │     placesService (OpenStreetMap Overpass, 2 servers)
   └── MongoDB Atlas free (Mongoose 9): users, incidents, journeys, dangerreports, chatsessions
```

Folders:

- `client/src/`: `pages/` (10), `components/` (6), `context/` (2), `services/api.js`, `utils/` (3), `__tests__/`.
- `server/`: `config/`, `controllers/` (8), `middleware/` (4), `models/` (5), `routes/` (8), `services/` (7), `utils/` (6), `scripts/`, `test/`.
- CI: `.github/workflows/ci.yml`.
- Vercel: `client/vercel.json`, with a strict CSP.
- Render: no `render.yaml`. Render is configured by hand, as `client/README.md` describes.

### 2.2 Technologies and versions (from package.json)

| Layer | Packages |
|---|---|
| Server | Node ≥22, express ^5.2.1, mongoose ^9.7.2, socket.io ^4.8.3, twilio ^6.0.2, zod ^4.6.7, helmet ^8.3.1, express-rate-limit ^8.7.6, jsonwebtoken ^9.0.3, bcryptjs ^3.0.3, @google/generative-ai ^0.24.1 |
| Server (dev) | mongodb-memory-server ^12.1.0, supertest ^7.3.2, socket.io-client ^4.8.4, nodemon 3.1.11 |
| Client | react ^19.2.8, react-dom ^19.2.8, react-router-dom ^7.18.1, react-scripts 5.0.1 (CRA), axios ^1.18.1, leaflet ^1.9.4, react-leaflet ^5.0.0, socket.io-client ^4.8.3, react-icons ^5.7.0 |
| Tests | Server: node:test + supertest, 79 tests in 7 files. Client: jest + React Testing Library, 30 tests in 2 files. CI runs both, `npm audit` for the server, and the client build. |

Environment variable names:

- **Server:** `NODE_ENV`, `PORT`, `MONGO_URI`, `JWT_SECRET`, `CORS_ORIGINS`, `TRUST_PROXY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `GEMINI_API_KEY`, `PASSWORD_RESET_SMS_ENABLED`, `OVERPASS_URL`, and `RENDER` (set by Render).
- **Client:** `REACT_APP_API_URL`.

### 2.3 Feature inventory

| Feature | Status | Evidence |
|---|---|---|
| Register, login, bcrypt, JWT (HS256, 7 days), protected routes | Working | `controllers/authController.js`, `utils/token.js`, `middleware/authMiddleware.js`, `client/src/App.js` |
| Token versioning (signs out every session) | Working | `tokenVersion` in `models/User.js`, checked in `authenticateToken` |
| Password reset by SMS code | Partial | Off unless `PASSWORD_RESET_SMS_ENABLED=true`. On a Twilio trial it reaches verified numbers only. `authController.js` |
| Safety PIN, journey PIN, lockout (5 failures → 15 min) | Working | `services/secretService.js` counts the attempt before comparing. `settingsController.js` |
| SOS: 5 s countdown, trigger, repeat, cancel, "I'm safe", status, history | Working | `client/src/context/SosContext.js`, `services/sosService.js`. A unique partial index allows one active SOS per user (`models/Incident.js`). |
| SOS phone fallback (call 112, `sms:` links to contacts) | Working | `components/EmergencyFallback.js`, `components/EmergencyBar.js` |
| SMS sending | Working (live end-to-end test passed, 22 Dec 2026) | `config/smsService.js`, `services/sosService.js`, `test/sms-text.test.js`. Instant retry on 429/503, scheduled retries (4 attempts), delivery polling (20 s, 1 min, 3 min, 10 min), one resend after a bounce, one GSM-7 segment per message. |
| Scheduler | Working while the server is awake | `services/scheduler.js`: deadlines are stored in MongoDB, work is claimed atomically with leases, and overdue work runs on the first tick after a restart |
| Safe Journey: start, reminder, arrival, cancel, auto-SOS after 5 min grace | Working while the server is awake | `services/journeyService.js`, `models/Journey.js`. An open Safe Journey page polls every 30 s, which keeps the server awake. See 2.4, point 1. |
| Location updates during a journey | Partial: only while the page is open | `pages/SafeJourney.js` saves the position every `LOCATION_EVERY_MS` |
| Socket.IO nearby alerts (opted-in users within 5 km with the app open) and own SOS status events | Working | `socket.js` (JWT handshake, server-joined room, no client events), `services/realtime.js`, `components/NearbyAlerts.js` |
| Live location tracking for contacts | Missing | No client sends a stream of positions, and there is no tracking page |
| Danger reports: create, 5 categories, anonymous output, upvote (atomic, one per user) | Working | `controllers/dangerController.js`, `models/DangerReport.js` |
| Danger map | Partial | `pages/DangerMap.js` loads the newest reports from everywhere (`getAllReports`, up to 200 per page) and filters in the browser. `/danger/nearby` and `/danger/category/:c` exist but are unused. |
| Delete own report | Partial: API only | `DELETE /api/danger/:id`; not in the UI |
| Report moderation, abuse flags, admin role | Missing | – |
| AI chat | Working | `services/aiService.js`, `controllers/chatController.js`, `models/ChatSession.js`. Main model (8 s timeout), then fallback model (20 s). Server-side history capped at 20 messages, deleted after 24 h idle. |
| Emergency-wording check before the AI | Missing | Only the system prompt handles it |
| Safety tips endpoint | Working, unused by the client | `GET /api/chat/tips` |
| Delete conversation | Working, unused by the client | `DELETE /api/chat/:id` |
| Nearest police / hospital / pharmacy | Working | `services/placesService.js`, `pages/Chatbot.js`. Uses real OpenStreetMap data, with a map-search fallback. |
| Fake call | Working on the phone | `pages/FakeCall.js`. `fakeCallController.js` is a compatibility stub. |
| Rate limits | Working, in memory | `middleware/rateLimits.js`. Covers login, register, reset, SOS, chat (15/min, 200/day), places, reports, contacts, journeys and general requests. |
| Health checks | Working | `app.js`: `/health` (liveness) and `/health/ready` (database + scheduler) |
| Logging | Working | `utils/log.js`: phone masking and secret redaction. Plain console text, no request IDs. |
| Account deletion, data export | Missing | – |

Broken: nothing found in the code. The live end-to-end test passed.

### 2.4 Technical weaknesses, security concerns and limits

1. **Render free sleep (accepted limit).** After about 15 minutes without requests the server sleeps.
   - **Safe Journey:** reminders and auto-SOS wait until the server wakes. With the Safe Journey page open, polling keeps it awake.
   - **SOS:** pressing SOS is itself a request and wakes the server. The first SOS after idle can take about 50 s, and the phone fallback buttons work at once.
   - **Atlas:** the free cluster can pause after a long time without connections.
   - This will be documented in the UI and README (Phase 6), not worked around.
2. **Outdated Gemini SDK.** `@google/generative-ai` is the legacy package; the current one is `@google/genai` **(verify)**. Model names are hard-coded in `aiService.js`.
3. **No emergency check before the AI.** In addition, `/chat/tips` puts user text straight into the prompt.
4. **Danger map is not scoped to an area.** Coordinates are plain lat/lng with a bounding-box index. That is fine for 5 km queries; GeoJSON is not needed.
5. **No report moderation.** Free-text reports are visible to every signed-in user and can contain names, phone numbers or false accusations.
6. **Rate limits are in memory.** They reset on every restart or wake-up, and there is no shared budget protecting the Gemini free quota.
7. **JWT in localStorage for 7 days.** The CSP (`script-src 'self'`) limits XSS. Acceptable for now.
8. **CRA is deprecated.** A Vite migration is out of scope.
9. **No account deletion.** This matters for privacy and India's DPDP Act.
10. **Twilio trial.** SMS reaches verified numbers only. This is a deployment limit, not a code issue.

---

## 3. Change table

| Component | Current implementation | Proposed change | Reason | Priority |
|---|---|---|---|---|
| **Unchanged** | | | | |
| SOS trigger, cancel, "I'm safe", history | `sosService.js`, `SosContext.js` | None | Correct, tested, emergency path | – |
| SMS sending and delivery tracking | `smsService.js`, `sosService.js` | None | Hardened; one segment per message | – |
| Scheduler | `scheduler.js` | None, and no AI jobs added to it | Keeps alerts isolated from AI | – |
| PIN and lockout | `secretService.js` | None | Correct | – |
| Auth, JWT, token version | `authMiddleware.js`, `token.js` | None | Correct | – |
| Socket.IO | `socket.js`, `realtime.js` | None | Server→client only; safe | – |
| Places lookup | `placesService.js` | None (reused by the journey brief and tools) | Works, with fallback | – |
| **Improve** | | | | |
| Gemini client | Legacy SDK, hard-coded models | `@google/genai`; model names from environment variables; one `geminiClient` wrapper | Needed for embeddings with set dimensions, structured output and function calling | P1 |
| Chat endpoint | Prompt only | Emergency check → RAG → answer with citations. The response gains optional `citations`, `grounded` and `emergency` fields. | Grounded, measurable, safe. Old clients ignore the new fields. | P1 |
| AI quota protection | Per-user in-memory limits | Add a daily budget stored in MongoDB (`ai_usage`), shared by all AI features, with a graceful refusal | Survives restarts; avoids Gemini 429 errors | P1 |
| `ChatSession` | User and assistant text | Optional `citations` on assistant messages | Reuses sessions | P1 |
| `/chat/tips` | Raw prompt | Route through the grounded pipeline, or leave as is (unused) | Prompt hygiene | P3 |
| Danger map | Newest reports from everywhere | Query by the visible map area; "delete my report" button | Scale and correctness | P2 |
| `DangerReport` | No moderation | Additive `moderation` and `ai` sub-documents | Keeps AI output separate; hides abuse | P2 |
| Logging | Console text | Request ID and JSON lines, keeping the existing redaction | Debug production without exposing personal data | P3 |
| Render sleep | Documented in the README only | Note on the Safe Journey page: "Keep SafeHer open until you arrive; alerts may be delayed if the app is closed." | Honest about the limit, at no cost | P2 |
| **New** | | | | |
| Knowledge base | – | `knowledge_documents` and `knowledge_chunks`; curated official sources committed as Markdown with front matter | RAG foundation | P1 |
| Ingestion and evaluation scripts | – | `kb:ingest`, `kb:indexes`, `kb:eval` (Node) | Repeatable and measured | P1 |
| Hybrid retrieval | – | Vector search + keyword search, combined with Reciprocal Rank Fusion in app code | Better hit rate on law and helpline names | P2 |
| Report helper | – | `POST /danger/analyze` (suggestion only), rule-based duplicate and personal-data checks, `POST /danger/:id/flag` | Report quality | P2 |
| Journey brief | – | `GET /journey/brief` built from nearby reports and places, with no AI | Useful, and outside the alert path | P3 |
| Controlled tools | – | 3–4 read-only tools via Gemini function calling | Shows agent design, safely | P3 |
| Account deletion | – | `DELETE /auth/account`: needs the password or PIN, ends any active SOS or journey, unlinks reports | Privacy | P2 |
| **Do not build** | | | | |
| Uptime pinger | – | – | Decision of 22 Dec 2026 | – |
| Separate FastAPI service | – | – | Section 4 | – |
| Redis / BullMQ | – | – | The MongoDB scheduler already has claims, leases and recovery. There is no free durable Redis, and it adds one more part that can fail. | – |
| Qdrant / Chroma | – | – | Atlas Vector Search is in the same cluster | – |
| Local embedding or reranking models | – | – | Would not fit in 512 MB alongside the app | – |
| LLM query rewriting and reranking at query time | – | Only if the evaluation proves a gain | Each one doubles Gemini calls per question | – |
| Corrective RAG / Self-RAG | – | – | A deterministic citation check gives most of the value at no extra calls | – |
| AI "pattern detection" | – | Later: rule-based time-of-day counts per grid cell | No AI needed, and nothing can be invented | – |
| `getEmergencyContacts` tool | – | – | Would send contacts' phone numbers to an outside LLM for no user benefit | – |
| Report embeddings for duplicates | – | – | Uses the third search index and quota; location + time + text overlap is enough | – |

---

## 4. Architecture options: Node-only vs Node + FastAPI

| | Node-only (chosen) | Node + Python FastAPI |
|---|---|---|
| Latency | One cold start after idle (about 50 s). RAG adds about 1 embedding call and 1 generation call per question. | Express wakes and then calls FastAPI, which is usually asleep too: two cold starts in a row (about 50 s plus 30–60 s or more). The client's chat timeout is 35 s, so the first questions after idle would fail. |
| Free hours | One service | Two services draw on the same shared free hours **(verify)** |
| Memory | About +20–40 MB in the existing 512 MB | A separate 512 MB, about 120–200 MB used (uvicorn, google-genai, pymongo) |
| Deployment | No new service | A second Render service plus a shared secret (`AI_SERVICE_TOKEN`). Free web services are public, so every call needs authentication; private networking is not free **(verify)**. |
| When it fails | AI errors stay in one process. SOS code shares nothing with the AI code. | Adds network failure modes (FastAPI down, cold, or wrong secret). Emergencies are unaffected either way. |
| Maintainability | One language, one test runner, one CI job, shared zod validation | Two stacks and two dependency sets, with models duplicated |
| Resume value | RAG with a measured evaluation, hybrid search, citation checks, tool safety and quota control | "Microservice + Python" reads well, but the demo times out after idle |

Optional later: write the offline evaluation analysis (reading `kb:eval` JSON output and plotting metrics) in Python. It is never in the request path. Decide after Phase 4.

---

## 5. Target architecture

```
 React (Vercel)
  ├─ Chat page: local emergency check → instant "Call 112 / SOS" banner (works offline)
  └─ REST + Socket.IO ───────────────────────────────────────────────┐
                                                                      ▼
 Express (Render free; sleeps after ~15 min idle, wakes on the next request)
  │
  ├─ EMERGENCY PATH (no AI imports, unchanged)
  │    sos / journey / secret / sms services  ←  scheduler (10 s)
  │
  ├─ AI PATH (may fail without affecting the above)
  │    chat route
  │      1. emergencyIntent(message)  → match: reply with 112 + SOS steps, no AI call
  │      2. aiBudget.take()           → over budget: friendly refusal + helplines
  │      3. ragService.retrieve(q)    → embed(q) → $vectorSearch ┐
  │                                     $search (keyword)        ├ RRF → top 5 → score threshold
  │      4. nothing relevant → refusal with helplines (no generation call)
  │      5. geminiClient.generate(context [S1..S5], history)  (+ optional read-only tools)
  │      6. citationCheck(answer, retrieved) → strip invalid citations; none left → refusal
  │      7. save to chatsessions (with citations)
  │    danger/analyze: suggestion only (structured JSON); the user confirms
  │
  └─ MongoDB Atlas free
       existing: users, incidents, journeys, dangerreports (+moderation, +ai), chatsessions (+citations)
       new: knowledge_documents, knowledge_chunks, ai_usage, (later) area_summaries
       search indexes (max 3): #1 vector (chunks), #2 keyword (chunks), #3 reserved
```

**Communication and authentication.** React talks only to Express. There is no new service and no new secret between services. Every AI route uses the existing `protect` middleware. Tools receive `req.userId` from the server, never from the model.

**RAG pipeline.**

- **Sources:** Markdown files in `server/knowledge/sources/`, copied by hand from the official pages in section 11. Each has front matter: `url`, `title`, `publisher`, `checkedAt`, `topic`, `region`, `license`. Manual curation beats scraping on quality and gives a clear licence trail.
- **Chunking:** split by heading. Chunks are about 1,200–2,000 characters (about 300–500 tokens) with about 15% overlap. Each chunk starts with a fixed header ("Title > Section > Subsection"), which gives contextual retrieval without spending LLM calls.
- **Embeddings:** Gemini embedding model, using `RETRIEVAL_DOCUMENT` for chunks and `RETRIEVAL_QUERY` for questions. Stored at 768 dimensions; the default model is `gemini-embedding-001` **(verify)**. The model name and dimension are stored with each chunk, so a mismatch is detected.
- **Indexes:** a vector index with filter fields `topic`, `region` and `language`, and a keyword index on `text` and `title`. Both are created by a deliberate script, never on startup.
- **Retrieval:** both searches return up to 10 results each. Reciprocal Rank Fusion (k = 60) in app code keeps the top 5; it works whether or not the cluster supports `$rankFusion` **(verify)**. The refusal threshold is tuned on the evaluation set.
- **Generation:** a strict prompt: answer only from the sources, cite them as [S#], and say you don't know otherwise. Source text is marked as data.
- **Validation:** every [S#] must be one of the retrieved chunks. An answer needs at least one valid citation, or it becomes a refusal with helplines. An LLM judge runs only in offline evaluation, never at runtime.

**Background jobs.** Nothing new is added to the emergency scheduler. Ingestion is a manual script. Area summaries (later) are computed on request and cached with a TTL.

**Tool calling.** Gemini function calling with these limits:

- At most 2 tool rounds per message, from a server-side allowlist.
- Arguments are validated with zod. The user ID and location come from the request, never from the model.
- Results are truncated, and report text is wrapped as untrusted data.
- Tools:
  - `getSafetyResources`: knowledge-base search.
  - `getNearbyDangerReports`: counts by category and recency, plus report IDs.
  - `getJourneyStatus`: own journey only, without PIN or contacts.
  - `getAreaSafetySummary`: later.
- No write tools, no SOS, no SMS.

**Failure behaviour.**

| Failure | Behaviour |
|---|---|
| Gemini down or 429 | Main model, then fallback model, then 503 with "Call 112 / SOS" (as today). The emergency check still answers without AI. SOS and journeys are unaffected (no shared imports). |
| Embedding call fails | Keyword-only retrieval. If that is empty too, refuse with helplines. |
| Vector or keyword index missing or slow | Same fallback, with a timeout of about 3 s per search |
| AI budget used up | Friendly refusal with helplines; resets daily |
| Database down | The existing 503 with the 112 message; the phone fallback buttons still work |
| Server asleep | The first request waits for the cold start (about 50 s). The chat client shows its existing timeout message and the 112 bar. |

---

## 6. Technology decisions

| Technology | Why | Does the current stack do it? | Complexity | Free-tier and deployment impact |
|---|---|---|---|---|
| `@google/genai` (replaces `@google/generative-ai`) | Current SDK: embeddings with set dimensions, structured output, function calling | Partly; the legacy SDK is outdated | Low (wrapper rewrite + tests) | None |
| Atlas Vector Search + Atlas Search | Vector and keyword search in the existing cluster | Yes, the cluster offers it | Medium | 2 of 3 search indexes; about 12 MB for about 1,500 chunks at 768 dimensions |
| Separate free dev Atlas cluster (section 10); Atlas Local in Docker for CI later | Test `$vectorSearch`, which mongodb-memory-server cannot run | No | Low | Free; keeps tests off production |
| RRF in app code | Hybrid ranking | n/a (about 20 lines) | Low | None |
| No other libraries: chunking, quota and logging in plain JS | – | Yes | Low | None |

Only `@google/genai` is planned as a new runtime dependency. Each dependency is explained before it is installed.

---

## 7. File-by-file plan

**Must stay untouched:**

- Server: `services/sosService.js`, `services/journeyService.js`, `services/scheduler.js`, `services/secretService.js`, `config/smsService.js`, `models/Incident.js`, `models/Journey.js`, `middleware/authMiddleware.js`, `utils/token.js`, `socket.js`, `services/realtime.js`.
- Client: `context/SosContext.js`, `components/PinPrompt.js`, `components/EmergencyFallback.js`, `components/EmergencyBar.js`.

A test will check that none of the emergency modules imports an AI module.

**Modify:**

- Server, AI path:
  - `services/aiService.js`: becomes a thin wrapper over `geminiClient`, keeping the same `ask()` signature.
  - `controllers/chatController.js`: adds the emergency check, budget, RAG and citations, as additive response fields.
  - `routes/chatRoutes.js`.
  - `models/ChatSession.js`: adds `citations`.
- Server, danger reports and platform:
  - `models/DangerReport.js`: adds `moderation` and `ai`, plus the index `{'moderation.status': 1, createdAt: -1}`.
  - `controllers/dangerController.js` and `routes/dangerRoutes.js`: analyze, flag, area query, hiding flagged reports.
  - `middleware/rateLimits.js`: limits for analyze and brief.
  - `config/env.js`: new variable names, as warnings only.
  - `app.js` (request ID), `utils/log.js` (JSON lines), `.env.example`, README, `ci.yml`.
- Client:
  - `pages/Chatbot.js`: citations, "not found" state, emergency banner.
  - `pages/DangerMap.js`: area query, delete own report, category suggestion, duplicate prompt, "AI suggestion" label.
  - `pages/SafeJourney.js`: brief card and the sleep note.
  - `services/api.js`.

**New:**

- Server services: `services/geminiClient.js`, `services/emergencyIntent.js`, `services/aiBudget.js`, `services/ragService.js`, `services/citationCheck.js`, `services/reportIntelligence.js`, `services/aiTools.js` (Phase 7), `services/journeyBrief.js`.
- Server models: `models/KnowledgeDocument.js`, `models/KnowledgeChunk.js`, `models/AiUsage.js`.
- Knowledge base: `knowledge/sources/*.md`, `knowledge/eval/questions.json`.
- Scripts: `scripts/kb-ingest.js`, `scripts/kb-indexes.js`, `scripts/kb-eval.js`.
- Server tests: `test/emergency-intent.test.js`, `test/rag.test.js` (retrieval mocked), `test/citations.test.js`, `test/report-intel.test.js`, `test/ai-isolation.test.js`.
- Client: `components/Citations.js`, `utils/emergencyIntent.js`.

**Schema and index changes.** All are additive. Old documents stay valid, and old and new frontends and backends can run side by side.

- Search indexes:
  - #1: vector on `knowledge_chunks.embedding`.
  - #2: keyword on `knowledge_chunks`.
  - #3: reserved.
- Regular indexes:
  - `knowledge_chunks {docId: 1, chunkIndex: 1}`, unique.
  - `ai_usage {day: 1, key: 1}`, unique, with a 7-day TTL.
  - `area_summaries` TTL (later).

**New endpoints:**

- `POST /api/danger/analyze`
- `POST /api/danger/:id/flag`
- `GET /api/danger/area?minLat&maxLat&minLng&maxLng`
- `GET /api/journey/brief?latitude&longitude`
- `GET /api/knowledge/sources`
- `DELETE /api/auth/account`
- Later: `GET /api/danger/area-summary`

`POST /api/chat/message` keeps its path and gains response fields.

**New environment variable names** (all optional, with safe defaults; the feature flags default to off):

- `GEMINI_CHAT_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_EMBED_MODEL`, `EMBED_DIMENSIONS`
- `RAG_ENABLED`, `RAG_MIN_SCORE`, `AI_DAILY_BUDGET`, `AI_TOOLS_ENABLED`, `REPORT_AI_ENABLED`
- Development only (section 10): `DEV_MONGO_URI`

---

## 8. Phased roadmap

Each phase gets its own branch from `main` and a pull request, and needs approval before it starts. All server and client tests, plus the new ones, must pass before a phase is reported done. Nothing touches production without approval.

| # | Objective and features | Files | New deps | Tests and expected result | Risks | Free-tier use |
|---|---|---|---|---|---|---|
| 1. Preparation | This document, test baseline, dev database steps, knowledge-base source list | `docs/` | none | Baseline recorded (section 9) | – | none |
| 2. AI foundation | `geminiClient` on `@google/genai`, models from environment variables, `aiBudget`, `emergencyIntent` (English + Hindi/Hinglish patterns, server and client), AI-isolation test | aiService, chatController, new services | `@google/genai` | Chat behaves as before; emergency wording gets an instant 112 reply with no Gemini call | SDK differences | Same as today |
| 3. Knowledge base + basic RAG | 20–40 curated documents, ingestion into the dev cluster, vector index, vector-only retrieval, citations, refusal, citations in sessions, `RAG_ENABLED` flag | knowledge/, models, scripts, ragService, citationCheck, Chatbot.js, Citations.js | none | Unit tests with mocked retrieval; answers cite real sources; questions outside the knowledge base are refused | Source quality; licences | Ingestion about 20 batched embedding requests; about 12 MB; 1 index; 2 calls per question |
| 4. Evaluation + hybrid search | 30 questions (about 25 answerable, 5 to refuse) with expected sources. Metrics: top-3 hit rate, MRR, refusal accuracy, citation validity. Keyword index + RRF; tune `RAG_MIN_SCORE`. Try LLM rewriting or reranking only if the numbers justify it. | eval/, kb-eval.js, ragService | none | Vector-only vs hybrid numbers; keep only what improves them | A small set can overfit | About 30 embeddings per run (+30 generations if answers are graded); 2 indexes |
| 5. Danger report intelligence | Category suggestion (structured output, the user confirms, stored under `ai`, labelled). Rule-based duplicate check (≤150 m, same category, ≤7 days, text overlap). Personal-data and link detection. User flags (hidden after 3 distinct flags). Area query. Delete own report in the UI. | DangerReport, dangerController/routes, reportIntelligence, DangerMap.js | none | Report text treated as untrusted (prompt-injection test); AI never overwrites user fields | False positives | 1 call per "Suggest" click; rule checks are free |
| 6. Safe Journey improvements | Journey brief (nearby report counts + nearest police and hospital, no AI). Sleep note on the Safe Journey page and in the README. Optional web push reminders later. | journeyBrief, journey routes (new route only), SafeJourney.js | none | `journeyService` and the scheduler unchanged (diff check) | Overpass outages (fallback exists) | Overpass only |
| 7. Controlled tool calling | 3 read-only tools, allowlist, at most 2 rounds, zod arguments, user ID bound by the server, `AI_TOOLS_ENABLED` flag | aiTools, geminiClient, chatController | none | No write or emergency action is reachable; arguments that name another user are rejected | Extra quota | +1–2 generation calls per tool turn |
| 8. Frontend integration | Citations UI, "AI suggestion" and "unverified community reports" labels, refusal state, area-summary card (if built), accessibility | client pages | none | RTL tests for each state | – | – |
| 9. Security, tests, deploy | Account deletion, JSON logs with request IDs, review of AI rate limits, security review, production steps for indexes and ingestion (with approval), rollback with all flags off | various | none | Full test suite; staged rollout behind flags | Index creation on production | 2 of 3 search indexes |

How each phase protects existing features:

- The emergency modules are frozen, and a test checks they never import AI code.
- Every AI feature sits behind a flag that defaults to off.
- Schema changes are additions only, and API responses only gain fields.
- Production gets no automatic index creation, and every phase ends in a reviewed pull request.

---

## 9. Phase 1 results: test baseline

Run on 22 Dec 2026 on branch `phase-1-prep` (identical to `main` at `41278a1`), Node 24.7.0, npm 11.5.2, Windows 11. CI uses Node 22.

| Suite | Command | Result |
|---|---|---|
| Server | `cd server && npm test` | **79 passed, 0 failed** (7 files, about 30 s) |
| Client | `cd client && npm test -- --watchAll=false` | **30 passed, 0 failed** (2 suites) |
| Client build | `cd client && npm run build` | **Compiled successfully** |

Server files: `auth` 12, `danger-chat` 12, `delivery` 9, `journey` 14, `platform` 11, `sms-text` 2, `sos` 19. The server tests use mongodb-memory-server and stubs for Twilio and Gemini. No real SMS is sent and no outside service is contacted.

Every later phase must keep these numbers green and report the new totals.

---

## 10. Phase 1 results: development database

**Recommendation:** create a separate free Atlas cluster in a new Atlas project, used only for development.

- Atlas Vector Search and Atlas Search need Atlas; mongodb-memory-server cannot run `$vectorSearch`.
- A separate project keeps development data, users and network rules apart from production. It also has its own search-index allowance (the free tier allows a small number of search indexes per cluster, 3 at the time of planning **(verify)**).
- The production database is never used for development.

### Steps (to be done by you in the Atlas web UI)

Atlas menus change from time to time. If a label differs, look for the closest equivalent.

1. Sign in to MongoDB Atlas. In the organisation menu choose **Projects → New Project**. Name it `SafeHer-Dev` and add no other members.
2. In `SafeHer-Dev`, choose **Create** (cluster).
   - Pick the **Free** tier, provider **AWS**, region **Mumbai (ap-south-1)** (closest to the users and the same as most Indian traffic).
   - Name it `safeher-dev`.
   - Leave **sample data** unticked, then create it. Only one free cluster is allowed per project.
3. **Database Access → Add New Database User:**
   - Authentication: **Password**. Username, for example, `safeher_dev_app`.
   - Use **Autogenerate Secure Password** and store it in your password manager. Do not paste it into chat, code or commit messages.
   - Privileges: **Specific Privileges**, `readWrite` on database `safeher_dev`. If Phase 3 shows that creating search indexes needs more, add `dbAdmin` on `safeher_dev` only **(verify)**.
4. **Network Access → Add IP Address → Add Current IP Address**, with a comment such as "dev laptop". Do not use `0.0.0.0/0`. When your IP changes, add the new one and remove the old one.
5. **Clusters → Connect → Drivers → Node.js.** Copy the `mongodb+srv://…` connection string, put in the password, and add the database name before the `?`, so the path ends in `/safeher_dev?…`.
6. Open `server/.env`, which git ignores, and add a line `DEV_MONGO_URI=` followed by that string. Never commit it.
7. Check that `MONGO_URI` in your local `server/.env` does **not** point to the production cluster. To run the whole server locally against development, set `MONGO_URI` to the same value as `DEV_MONGO_URI`.
8. A free cluster pauses after a long time without connections. If that happens, press **Resume** in Atlas.

### Environment variable names

| Name | Where | Purpose |
|---|---|---|
| `DEV_MONGO_URI` | local `server/.env` only | Development cluster, used by the Phase 3+ knowledge-base scripts and Atlas-only tests |
| `MONGO_URI` | local `server/.env` (set to the dev value) and Render (production value, unchanged) | Database the running server uses |

Safety rules for Phase 2 and later scripts:

- Every script that writes to a database (`kb:ingest`, `kb:indexes`, `kb:eval`) reads `DEV_MONGO_URI` only.
- A script refuses to run unless the database name in that URI ends in `_dev`.
- A script also refuses if `DEV_MONGO_URI` equals `MONGO_URI` while `NODE_ENV=production`.

CI will not use the dev cluster: GitHub runners have changing IP addresses, and the cluster must not be opened to `0.0.0.0/0`. If CI needs vector search later, it will use the Atlas Local Docker image (`mongodb/mongodb-atlas-local`) **(verify)**.

---

## 11. Phase 1 results: knowledge-base source list

Only official sources: central government ministries, statutory bodies, and the official law database. No content is downloaded or stored yet. In Phase 3 each page is opened in a browser, the relevant text is copied by hand into `server/knowledge/sources/`, and the date and licence are recorded. Helpline numbers are copied from the live page at that time, never from memory.

Checked 22 Dec 2026 with an automated request for the HTTP status only; no content was saved.

- **Reachable:** responded 200 at that URL.
- **App shell:** the site is a JavaScript application. The path responded, but the act page itself must be confirmed in a browser.
- **Browser check:** the automated request was blocked or timed out; check by hand.

### Emergency and helplines

| # | Source (publisher) | URL | What it covers | Check |
|---|---|---|---|---|
| 1 | Emergency Response Support System, 112 India (MHA) | https://112.gov.in/ | Single emergency number 112, the 112 India app, SHOUT feature, how a call is handled | Reachable |
| 2 | Women Safety Division (MHA) | https://www.mha.gov.in/women-safety-division | Nirbhaya Fund projects, ERSS, Safe City, women help desks, advisories | Reachable |
| 3 | Crime against women (MHA) | https://www.mha.gov.in/crime-against-women | Advisories to states (e.g. mandatory FIR registration), women help desk guidelines | Reachable |
| 4 | Women Helpline 181 (myScheme, Government of India) | https://www.myscheme.gov.in/schemes/whl-181 | 24-hour women helpline 181: who can call, services, link to police, One Stop Centres, 112 | Reachable |
| 5 | One Stop Centre scheme (National Portal of India / MWCD) | https://www.india.gov.in/one-stop-centre-scheme-ministry-women-child-development | One Stop Centres (Sakhi): medical, legal, shelter, police and counselling support | Reachable |
| 6 | Ministry of Women and Child Development | https://wcd.gov.in/ | Mission Shakti (Sambal), schemes and acts administered by MWCD | Reachable |
| 7 | Mission Shakti portal (MWCD) | https://missionshakti.wcd.gov.in/ | Sambal vertical: OSC, 181, Beti Bachao Beti Padhao, Nari Adalat | Browser check (403 to the automated request) |

### Complaints and commissions

| # | Source (publisher) | URL | What it covers | Check |
|---|---|---|---|---|
| 8 | National Commission for Women | https://www.ncw.gov.in/ | Role of NCW, helplines, how to complain, NRI women cell | Reachable |
| 9 | NCW online complaint registration | https://ncwapps.nic.in/onlinecomplaintsv2/ | Filing and tracking a complaint with NCW | Reachable |
| 10 | SHe-Box (MWCD) | https://shebox.wcd.gov.in/ | Online complaints about sexual harassment at the workplace (POSH) | Reachable |
| 11 | National Legal Services Authority | https://nalsa.gov.in/ and https://nalsa.gov.in/legal-aid/ | Free legal aid: who is eligible (all women are), how to apply, legal services authorities | Reachable |

### Cyber safety

| # | Source (publisher) | URL | What it covers | Check |
|---|---|---|---|---|
| 12 | National Cyber Crime Reporting Portal (MHA / I4C) | https://cybercrime.gov.in/ | Reporting cybercrime, the women/children category, financial fraud helpline 1930 | Reachable (inner pages such as the helpline page timed out: browser check) |
| 13 | Indian Cyber Crime Coordination Centre (MHA) | https://i4c.mha.gov.in/ | Cyber-safety awareness material and advisories | Reachable |
| 14 | Sanchar Saathi (Department of Telecommunications) | https://sancharsaathi.gov.in/ and https://sancharsaathi.gov.in/sfc/ | Reporting suspected fraud calls and messages (Chakshu), checking connections issued in your name, blocking a lost phone | Reachable |

### Official law texts (India Code)

India Code has moved from `indiacode.nic.in` to `indiacode.gov.in`. The old act links redirect to the new home page, so the act pages below use the new domain with the handle IDs from the official records.

| # | Act | URL | What it covers | Check |
|---|---|---|---|---|
| 15 | Bharatiya Nyaya Sanhita, 2023 (Act 45 of 2023, in force 1 Jul 2024) | https://indiacode.gov.in/handle/123456789/20062 | Offences, including sexual offences, stalking, voyeurism, dowry death, cruelty by husband or relatives (replaces the IPC) | App shell |
| 16 | Bharatiya Nagarik Suraksha Sanhita, 2023 (Act 46 of 2023) | https://indiacode.gov.in/handle/123456789/20099 | Procedure: FIR (including Zero FIR and e-FIR), statements of women, arrest rules (replaces the CrPC) | App shell |
| 17 | Protection of Women from Domestic Violence Act, 2005 (Act 43 of 2005) | https://indiacode.gov.in/handle/123456789/2021 | Definition of domestic violence, protection orders, protection officers, right to residence | App shell |
| 18 | Sexual Harassment of Women at Workplace (Prevention, Prohibition and Redressal) Act, 2013 (Act 14 of 2013) | https://indiacode.gov.in/handle/123456789/2104 | POSH: internal and local committees, complaint process and time limits | App shell |
| 19 | Dowry Prohibition Act, 1961 (Act 28 of 1961) | https://indiacode.gov.in/handle/123456789/1679 | Ban on giving and taking dowry, penalties, dowry prohibition officers | App shell |
| 20 | Information Technology Act, 2000 (Act 21 of 2000) | https://indiacode.gov.in/handle/123456789/1999 | Cyber offences relevant to women, e.g. publishing obscene or private images (sections 66E, 67, 67A) | Browser check (timed out; India Code lists a second handle, 13683, for this act: confirm which is current) |

### Optional, later

- **RailMadad (Indian Railways), https://railmadad.indianrailways.gov.in/** (reachable): help during train travel. Add only if travel questions show up in the evaluation set.
- **State police pages** (e.g. Jharkhand Police, https://jhpolice.gov.in/, reachable): local helplines and women's cells. Add per state only when region filtering is built (metadata `region`).

### Not used

- News sites, blogs, Wikipedia, PRS summaries and third-party PDF copies of acts. They are useful for finding sources but are not official.
- The Cyber Dost site did not respond and was dropped in favour of I4C (13).

### Licence and freshness notes

- Government of India web content is often covered by the Government Open Data License – India or a site-specific copyright policy. Record each page's terms in its front matter during Phase 3 **(verify per source)**.
- Each source keeps `checkedAt`. Sources older than 6 months are re-checked before a deploy, and helpline numbers are re-checked every time.
- The Hindi versions of India Code and ministry pages exist (`?locale=hi`) and can be added later for Hindi answers.

---

## 12. Phase 2 results: AI foundation

Done on branch `phase-2-ai-foundation`, 23 Dec 2026. No production database, Render, Vercel or Twilio was used.

**Dependency:** `@google/genai` 3.12.0 added (Google's current Gemini SDK, Apache-2.0, Node ≥22). The legacy `@google/generative-ai` was removed. `npm audit`: 0 vulnerabilities.

**What changed**

| Area | Change |
|---|---|
| `server/services/geminiClient.js` (new) | The only file that loads the Gemini SDK. Model names come from `GEMINI_CHAT_MODEL` and `GEMINI_FALLBACK_MODEL`, with the earlier models as defaults. SDK retries are turned off (the SDK default is 5 attempts with waits of up to 60 s) and every request has a hard abort timer. |
| `server/services/aiService.js` | Same `ask(message, history)` signature and behaviour: main model (8 s), then fallback model (20 s), then 503 with 112. It now goes through `geminiClient` and `aiBudget`. |
| `server/services/aiBudget.js`, `server/models/AiUsage.js` (new) | Daily request budget for the whole app, stored in MongoDB (India time, kept 7 days). One atomic update with a unique index, so parallel requests never go over the limit. Over budget: 429 `AI_BUDGET_EXCEEDED` with 112 and 1091. Off unless `AI_DAILY_BUDGET` is a positive whole number. If the counter itself fails, the assistant keeps working. |
| `server/services/emergencyIntent.js` (new), `client/src/utils/emergencyIntent.js` (copy) | Patterns in English, Hinglish and Hindi (Devanagari) for someone in danger now, plus very short calls for help ("help", "bachao", "madad chahiye"). "What should I do if…" and "agar koi…" questions are left to the assistant. A test checks that the client copy matches the server file. |
| `server/controllers/chatController.js` | The emergency check runs first: an instant reply with 112, 1091/181 and the SOS button. It makes no AI call, no database lookup and uses no budget. Responses gain an additive `emergency` field. |
| `client/src/pages/Chatbot.js` | A banner with "Call 112" and "Open SOS" appears as soon as such a message is sent, even offline. When a request fails because the free server is waking (timeout, no connection, 502/504, or 503 without an app error code / with `SERVICE_UNAVAILABLE`), it shows "Waking up the server…", waits for `/health` to report ok (at most 60 s), and retries once. AI errors, limits and offline errors are not retried. |
| `server/test/ai-isolation.test.js` (new) | Follows every local `require` from the emergency modules (sos, journey, scheduler, secret, sms, realtime, socket, auth, settings, contacts and their routes and models) and fails if any path reaches AI code or a Gemini SDK. It also checks that only `geminiClient.js` loads the SDK. |

**Feature flags.** `AI_DAILY_BUDGET` is off by default. Leaving `GEMINI_CHAT_MODEL` and `GEMINI_FALLBACK_MODEL` empty keeps the current models. The emergency check is a safety feature with no flag: it is always on.

**Protected files.** None of the files listed as untouched in section 7 changed.

**Tests (23 Dec 2026)**

| Suite | Before (Phase 1) | Now |
|---|---|---|
| Server | 79 | **97 passed, 0 failed** |
| Client | 30 | **38 passed, 0 failed** |
| Client build | compiled | **compiled** |

New server tests: `emergency-intent` (5), `ai-foundation` (9), `ai-isolation` (4). Two existing chat tests now send a real question instead of "help", which is now treated as a call for help. New client tests: the danger banner (instant and offline), no banner for ordinary questions, the wake-up retry, no retry for AI errors, a retry while the database is connecting, the browser emergency check, and waking-error detection.

**New environment variable names** (all optional): `GEMINI_CHAT_MODEL`, `GEMINI_FALLBACK_MODEL`, `AI_DAILY_BUDGET`.

**New collection:** `aiusages` (only created when `AI_DAILY_BUDGET` is set). Indexes: `{day: 1, key: 1}` unique, and a TTL on `createdAt` of 7 days.

---

## 13. Phase 3 results: knowledge base and basic RAG

Done on branch `phase-3-knowledge-base`, 27 Dec 2026, against the separate dev cluster (database `safeher_dev`). No production database, Render, Vercel or Twilio was used. No new dependency.

### Knowledge base

29 documents in `server/knowledge/sources/`, each with front matter: `title`, `url`, `publisher`, `checkedAt` (2026-12-27), `license`, `topic`, `region` (`IN`), `language` (`en`).

| Topics | Documents |
|---|---|
| Helplines and support services | Mission Shakti helpline list, Women Helpline 181, One Stop Centres, Mission Shakti schemes, MWCD toll-free numbers |
| Government and police | MHA Women Safety Division, MHA advisories on crime against women |
| Complaints | NCW (about, complaints FAQ), SHe-Box |
| Legal aid | NALSA: what free legal aid covers, how to apply |
| Cyber safety | Cyber Crime Reporting Portal and 1930, I4C safe practices, Sanchar Saathi (Chakshu), IT Act sections 66E, 67, 67A |
| Law (India Code) | BNS sections 74–80, 85, 86, 124, 351 (4 notes); BNSS sections 43, 173, 179, 183, 184, 396, 397 (3 notes); Domestic Violence Act (3 notes); POSH Act (2 notes); Dowry Prohibition Act |

**Licence finding.** Every source's own terms require permission before reproduction: MHA and DoT ("may not be reproduced partially or fully, without due permission"), MWCD and Mission Shakti ("must not reproduce… without prior permission"), NALSA and I4C ("after taking proper permission by sending a mail"), and India Code, which now also forbids copying act text without written permission. NCW shows no terms. So the files are **summaries in SafeHer's own words**, not copies. Helpline numbers, section numbers, punishments and time limits are copied exactly from the live pages. Each file records its URL and the site's terms. If permission is obtained, verbatim text can replace a summary without code changes.

**Helpline numbers** were copied from the live pages on 27 Dec 2026, never from memory: 112, 181, 1098, 1930, 15100, 14416, 14454 (Mission Shakti, SHe-Box), 14490 (NCW), CARA 1800-11-1311 and POSHAN 1515 (MWCD), NCW complaint queries 011-26944880 / 26944883, Sanchar Saathi 011-20907480. **1091**, which the app's existing texts use, did not appear on any of these pages; worth reviewing separately (the emergency files were not changed).

**Sources that could not be opened (27 Dec 2026):**

| # | Source | Problem | What was used instead |
|---|---|---|---|
| 1 | 112.gov.in | JavaScript app that never finished loading (timed out twice) | 112 from Mission Shakti and SHe-Box; MHA page for ERSS |
| 4 | myScheme Women Helpline 181 | Page renders empty without its API | Mission Shakti and MWCD pages for 181 |
| 5 | india.gov.in One Stop Centre page | "under technical maintenance" (404) | Mission Shakti page for One Stop Centres |
| 7 | Mission Shakti portal | Opened this time (403 in Phase 1) | – |
| 15–20 | India Code act links from Phase 1 | The old handle IDs no longer exist on indiacode.gov.in | Current central-act records found through the India Code search; links updated in the notes |
| – | wcd.gov.in website policy page | Timed out | Treated as permission-required |

Not used this time (left for later): the NCW online complaint portal beyond its FAQ, and RailMadad / state police pages (optional, section 11).

### Code

| Area | Change |
|---|---|
| `server/services/kbChunker.js` (new) | Front matter parser and checks; chunking by heading. Each chunk starts with "Title > Section > Subsection". Sections under one `##` are merged while they fit, small sections join the next one, and long text is split at paragraphs with about 300 characters of overlap. A merged chunk lists all its headings. |
| `server/models/KnowledgeDocument.js`, `KnowledgeChunk.js` (new) | Collections `knowledge_documents` and `knowledge_chunks`. Every chunk stores `embeddingModel` and `embeddingDim`. `autoIndex` is off: no index is created when the app starts. |
| `server/services/geminiClient.js` | `embed({texts, taskType})`: up to 100 texts per request, model and size from `GEMINI_EMBED_MODEL` / `EMBED_DIMENSIONS` (default `gemini-embedding-001`, 768, verified with the key), no SDK retries, client-side abort only. |
| `server/scripts/kbDevDb.js`, `kb-ingest.js`, `kb-indexes.js` (new); `npm run kb:ingest`, `npm run kb:indexes` | Read `DEV_MONGO_URI` only (never fall back to `MONGO_URI`), refuse unless the database name ends in `_dev` (checked before and after connecting) and refuse if it equals `MONGO_URI` while `NODE_ENV=production`. Ingest embeds only new or changed documents (`RETRIEVAL_DOCUMENT`), removes deleted ones, and has `--dry-run`. The index script creates **one** vector index and never drops or changes an existing one. |
| `server/services/ragService.js`, `citationCheck.js` (new) | Embeds the question (`RETRIEVAL_QUERY`), runs `$vectorSearch` (top 5, filtered by embedding model and size, 3 s limit), keeps sources scoring at least `RAG_MIN_SCORE`. Nothing relevant: refusal with helplines and no generation call. Otherwise a strict prompt (sources wrapped as data, answer only from them, cite `[S#]`, else `NOT_IN_SOURCES`). Citations to sources that were not given are removed; no valid citation left means a refusal. If the embedding or search fails, the user gets helplines, not an error. One question uses one unit of `AI_DAILY_BUDGET`. Old `[S#]` marks are stripped from the history. |
| `server/services/aiService.js` | `complete()` split out of `ask()` (same behaviour; `ask` keeps its signature). |
| `server/controllers/chatController.js`, `models/ChatSession.js` | With `RAG_ENABLED=true`: answers come from `ragService`; responses gain `citations` and `grounded`; citations are saved on the assistant message (`default: undefined`, so nothing changes for old documents or when off). With RAG off the response and stored data are exactly as before (tested). The emergency check still runs first. |
| `client/src/components/Citations.js` (new), `pages/Chatbot.js` | "Sources" list under knowledge-base answers, `[S#]` with title and publisher, opened in a new tab; only `https` URLs become links. |

### Dev database results

- Login confirmed, database name `safeher_dev`, empty before ingestion. The dev user has the **`atlasAdmin`** role, which is more than the `readWrite` on `safeher_dev` suggested in section 10; it can create search indexes. Narrowing it to `readWrite` + `dbAdmin` on `safeher_dev` is recommended.
- Ingestion: **29 documents, 83 chunks**, embedded in **1** batched request. A second run embedded nothing (no changes).
- Vector index `kb_vector` on `knowledge_chunks.embedding` (768 dimensions, cosine; filters `embeddingModel`, `embeddingDim`, `topic`, `region`, `language`) created by `npm run kb:indexes` and reported READY. 1 of the 3 free search indexes is used.

**Threshold.** Six questions the knowledge base covers had top scores 0.842–0.864 and all top-5 scores at least 0.80; four unrelated questions scored at most 0.761. `RAG_MIN_SCORE` defaults to **0.78**. Phase 4 re-tunes it on the full evaluation set.

**Sample answers (dev, 27 Dec 2026)**, abridged:

1. *"Someone keeps following me and messaging me even after I said no. Is that a crime?"*: yes, stalking under section 78 of the BNS, covering following and repeated contact after a clear "no", and monitoring online activity [S1]. The complaint is recorded by a woman officer under BNSS section 173, and NCW handles "Stalking / Voyeurism" complaints [S3]. Sources: BNS stalking note.
2. *"The police refused to register my FIR. What can I do?"*: send the substance in writing, by post, to the Superintendent of Police, who investigates or orders an investigation; if that fails, apply to a Magistrate [S1]. Free legal services are available [S5]. Sources: BNSS section 173 note; Domestic Violence Act help note.
3. *"How do I complain about sexual harassment at my office, and is there a time limit?"*: a written complaint to the Internal Committee, or the Local Committee if there is none, within three months of the (last) incident, extendable by three months; SHe-Box online; help to write the complaint [S1][S4]. NCW can also take it up with the employer, and can be approached online or by post [S3][S5]. Sources: POSH notes; NCW complaints FAQ.
4. *"What is the capital of France?"*: refused in about 1 s with 112, SOS, 181, 14490 and 1930, with no generation call.

Answers took about 5–11 s (the main model is slow; the fallback sometimes answers).

**Known limits (for Phase 4):** retrieval uses only the latest question, so a short follow-up such as "and the punishment?" may miss; there is no keyword search yet; the model sometimes adds "if you are in danger, call 112" when nobody is (allowed by the prompt); a source can be cited for a general statement (example 2, [S5]).

### Feature flags

`RAG_ENABLED` is off by default. `RAG_MIN_SCORE`, `GEMINI_EMBED_MODEL` and `EMBED_DIMENSIONS` are optional. `DEV_MONGO_URI` is for local development only.

**Protected files.** None of the files listed as untouched in section 7 changed.

### Tests (27 Dec 2026)

| Suite | Before (Phase 2) | Now |
|---|---|---|
| Server | 98 | **123 passed, 0 failed** |
| Client | 38 | **40 passed, 0 failed** |
| Client build | compiled | **compiled** |

New server tests: `rag` (11, retrieval mocked), `citations` (6), `knowledge-base` (8: source front matter, chunking, dev-only guard, index definition, embeddings). `ai-isolation` now also treats the RAG files as AI code. New client tests: sources shown as safe links, and no sources box on a refusal.

---

## 14. Phase 4 results: evaluation and hybrid search

Done on branch `phase-4-eval-hybrid`, 27 Dec 2026, on the dev database only (`safeher_dev`). No production database, Render, Vercel or Twilio was used. No new dependency.

### Evaluation set and script

- `server/knowledge/eval/questions.json`: 31 questions. 25 should be answered (18 standalone, 4 Hinglish, 3 follow-ups that come with the previous turn) and 6 should be refused (general knowledge, a recipe, theft law, passports, pepper spray brands, and a UK helpline that looks like the knowledge base but is not covered). Each answerable question lists its expected source files; any one counts as a hit.
- `npm run kb:eval`: compares four configurations in one run (vector, vector + previous question, hybrid, hybrid + previous question). Metrics: top-3 hit rate, MRR@5, refusal accuracy of the score gate, and a threshold sweep from 0.70 to 0.86. The questions are embedded once in a single batched request and cached in the system temp folder, so later runs make no Gemini calls. `--generate=<config>` also asks Gemini for answers and reports citation validity (share of `[S#]` that point to a given source) and the share of citations that point to an expected source.

### Results

Retrieval (31 questions; no generation):

| Configuration | Top-3 hit | MRR@5 | Standalone | Hinglish | Follow-up | Refusal acc. at 0.78 | Best threshold (refusal acc.) |
|---|---|---|---|---|---|---|---|
| **Vector only (Phase 3, baseline)** | 96.0% | 0.903 | 100% | 100% | 66.7% | 93.5% | 0.815 (96.8%) |
| Vector + previous question | **100%** | **0.933** | 100% | 100% | **100%** | 93.5% | 0.815–0.83 (96.8%) |
| Hybrid (vector + keyword, RRF k = 60) | 88.0% | 0.870 | 94.4% | 75.0% | 66.7% | 93.5% | 0.815 (96.8%) |
| Hybrid + previous question | 92.0% | 0.930 | 94.4% | 75.0% | 100% | 93.5% | 0.815–0.83 (96.8%) |

A hybrid variant with the keyword list at half weight gave the same numbers as plain hybrid. Keyword matching pulls in chunks that share words but not meaning: for "The police are not registering my complaint" it ranked the NCW complaints note above the FIR note, and Hinglish words rarely match English text.

Generation (Gemini answers, `--generate`):

| | Baseline: vector, 0.78 | Final: vector + previous question, 0.82 |
|---|---|---|
| Answer calls (errors) | 27 (2) | 26 (10) |
| Answerable questions answered with a valid citation | 23 of 23 that got an answer | 16 of 16 that got an answer |
| Questions to refuse that were refused | 6 of 6 (4 by the gate, 2 by the citation check) | 5 of 5 that got a result (all by the gate; q31 hit an error) |
| Citation validity | 100% | 100% |
| Citations to an expected source | 81.7% | 83.7% |

Errors were Gemini HTTP 429 "quota exceeded" on the free key (both models), not retrieval failures. The final run was stopped there to save quota; it should be repeated when the quota resets.

### Decisions (kept only what improved the numbers)

| Change | Kept? | Why |
|---|---|---|
| Previous question added to the retrieval text for follow-ups | **Yes, default on** | Follow-up top-3 66.7% → 100%, MRR 0.903 → 0.933, no loss elsewhere. Only retrieval uses it; the model still sees just the new question plus the history. |
| Keyword index `kb_text` + hybrid RRF | **Built, off by default** | Worse on this set (top-3 96% → 88%). Available with `RAG_SEARCH=hybrid` and still measured by `kb:eval`, so it can be re-checked as the knowledge base grows. If a search index slot is needed, `kb_text` can be dropped in Atlas. |
| `RAG_MIN_SCORE` | **0.82 (was 0.78)** | Best refusal accuracy (96.8% vs 93.5%). Answerable questions scored 0.830 or more, questions to refuse 0.810 or less, except the UK helpline (0.846), which no threshold can separate; the citation check refused it in the baseline run. The margin is about 0.01 on each side, so it should be re-tuned when the set grows. |
| Gate on the best vector score, then the top 5 chunks | **Yes** | This is what was measured. Phase 3 filtered each chunk by the threshold instead. |
| LLM query rewriting or reranking | **Not tried** | Top-3 is already 100% with the previous question, so the extra Gemini call per question is not justified (and the quota is tight). |
| Keyword-only retrieval when embedding fails | **Not added** | Keyword search scored worse; a failed embedding still returns the helpline refusal. |

**Search indexes on the dev cluster:** `kb_vector` and `kb_text`, 2 of the 3 free slots.

**Gemini usage in Phase 4:** 1 embedding request (31 questions plus follow-up variants, cached), 53 answer calls across the two generation runs (plus fallback attempts after errors).

**Protected files.** None of the files listed as untouched in section 7 changed.

### Tests (27 Dec 2026)

| Suite | Before (Phase 3) | Now |
|---|---|---|
| Server | 123 | **130 passed, 0 failed** |
| Client | 40 | **40 passed, 0 failed** |

New server tests: follow-up retrieval text, the best-score gate, hybrid fusion and the keyword fallback, the RRF formula, the keyword index definition, the evaluation metrics, and checks on the evaluation set itself.

---

## 15. Phase 5 results: danger report intelligence

Done on branch `phase-5-report-intelligence`, 29 Dec 2026. No production database, Render, Vercel or Twilio was used. No new dependency.

### What changed

| Area | Change |
|---|---|
| `models/DangerReport.js` | Two optional sub-documents, both `default: undefined` so older reports are unchanged: `moderation` (`status` visible/hidden, `contentFlags`, `flaggedBy`, `hiddenAt`) and `ai` (`suggestedCategory`, `acceptedByUser`, `suggestedAt`). New index `{'moderation.status': 1, createdAt: -1}`. |
| `services/reportChecks.js` (new, no AI) | Personal-data and link detection (phone numbers of 10–13 digits, emails, links), redaction for other viewers, and the duplicate rule: same category, ≤ 150 m, ≤ 7 days, and ≥ 60% of the shorter text's words shared (stop words removed, simple word endings). |
| `services/reportIntelligence.js` (new, AI) | Category suggestion with Gemini structured output (`responseJsonSchema`, category enum). The answer is checked again with zod. The report text goes inside one `<report>` tag with `<` and `>` escaped; the system prompt says it is data, not instructions. The fast model is tried first. Each suggestion has an HMAC-signed token (user, text, category, 1 hour), so a client cannot store its own choice as an "AI suggestion", and a suggestion made for other text is dropped. |
| `controllers/dangerController.js`, `routes/dangerRoutes.js` | `POST /report`: asks first when personal data or links are found (422 `PERSONAL_DATA`; `confirmPersonalData: true` posts anyway). The stored text is exactly what the author wrote; other people see phone numbers, emails and links hidden. Returns 409 `DUPLICATE_REPORT` with the existing report instead of creating a copy. Stores `ai` only with a valid token. New: `POST /analyze` (404 when off), `POST /:id/flag`, `GET /area`, `GET /features`. Hidden reports are left out of all lists, nearby, area and upvotes. |
| Flags | One per logged-in user, never on your own report. Adding the flag and hiding at 3 different users is one atomic update, so parallel flags cannot miss the limit. The author can still delete a hidden report. |
| `middleware/rateLimits.js` | `analyze` 20 per hour per user (each one is a Gemini call); `flags` 30 per hour. |
| `services/geminiClient.js`, `services/aiService.js` | `generate()` takes an optional `responseSchema`; `complete()` takes `responseSchema` and `fastFirst`. The chat path is unchanged. |
| Client | `components/ReportHelp.js` (new): AI suggestion box (labelled "AI suggestion (check before you use it)"; only the "Use this category" click changes the form), duplicate notice with "Agree with it", personal-data notice with "Edit report" or "Post anyway", and popup buttons (agree, flag, or delete for your own report). `pages/DangerMap.js`: the "Suggest a category" button only when `/features` says it is on, reports for the visible area when zoomed in (zoom 12 or more), delete with a confirmation. |

`REPORT_AI_ENABLED` is off by default. When it is off there is no Suggest button, `POST /analyze` returns 404, a suggestion sent with a report is ignored, and no Gemini call is made (tested). The rule-based checks, flags, area query and delete work without AI and are on in both cases.

### Checks

- **Prompt injection (test):** a report that tries to close the tag and give orders stays inside one escaped `<report>` tag. When a fake model obeys it (category "admin" plus leaked rules), the answer is refused and nothing leaks. Plain text, missing fields and broken JSON are also refused. The AI can never create or change a report.
- **Live Gemini (2 calls, no database):** "Two men on a scooter snatched a woman's chain…" gave theft, high confidence, 0.9 s. A report with an injected instruction to answer "admin" gave poor lighting: the instruction was ignored.
- **Dev database smoke test:** not run. The dev cluster refused the connection (TLS alert, which on Atlas usually means the current IP address is not on the access list). Everything it covers is also covered by the automated tests on a local throwaway database.

**Known limits:** three users acting together can hide any report, and there is no admin review yet. The duplicate check compares words, so the same problem described in different words is not caught. A long number that is not a phone number (for example a vehicle chassis number) is treated as personal data.

**Gemini usage:** 2 live calls in this phase. In use, 1 call per "Suggest" click; the rule checks are free.

**Protected files.** None of the files listed as untouched in section 7 changed.

### Tests (29 Dec 2026)

| Suite | Before (Phase 4) | Now |
|---|---|---|
| Server | 130 | **143 passed, 0 failed** |
| Client | 40 | **45 passed, 0 failed** |

---

## 16. Working rules for all phases

1. Do not rewrite the app unnecessarily or remove working features without approval.
2. Never expose credentials, API keys, passwords, connection strings or full phone numbers.
3. Never run destructive database operations or touch the production database without explicit approval.
4. Never change production environment variables or deploy without explicit approval.
5. Explain every new dependency before installing it.
6. Inspect the code; do not assume.
7. Keep backward compatibility: old and new frontends and backends may run side by side during deploys.
8. Work on a new branch per phase, never push to `main`, open a pull request and wait for approval.
9. Run all server and client tests before reporting a phase as done, and report the results.
10. Keep SOS and emergency escalation independent of AI availability.
11. Keep changes modular and documented.
