# SmartLeads BI — Standalone Backend Harness

This folder proves the **SmartLeads BI backend works on its own**, independent of
the Next.js frontend, the database, and the ML/AI model.

The production backend lives in the main project under `src/app/api/**` (the HTTP
endpoints) and `src/lib/**` (the business logic). This harness re-hosts that same
logic in a **plain Node.js HTTP server** so you can run, test, and demo it anywhere.

---

## What is inside

```
smartleads-standalone/
├── server.js            # Zero-framework HTTP server (router, JSON/multipart/cookie
│                        #   parsing, SSE streaming) + serves frontend/index.html
├── package.json         # Declared dependencies (installed via npm install)
├── .env.example         # Copy to .env
├── README.md
├── VIDEO_SCRIPT.md      # 8+ minute video script for the professor
├── frontend/
│   └── index.html       # Simple single-page test UI (served at http://localhost:4010/)
├── routes/              # One file per API group — mirrors src/app/api/**
│   ├── auth.js              (login / register / me / logout)
│   ├── leads.js             (GET / DELETE / PATCH)
│   ├── approvals.js         (GET / POST)
│   ├── chat.js              (POST — AI assistant)
│   ├── events.js            (GET — Server-Sent Events)
│   ├── keys.js              (GET / POST / DELETE / PATCH)
│   ├── live-feed.js         (GET — dashboard snapshot)
│   ├── marketing.js         (POST — AI marketing strategy)
│   ├── mock-social.js       (GET / POST — social comment → lead)
│   ├── reviews-generate.js  (POST — product reviews)
│   ├── seed.js              (POST — demo data)
│   ├── social-analytics.js  (GET / POST)
│   ├── upload.js            (POST — CSV / XLSX / JSON import)
│   └── competitor-reviews.js (POST — competitor analysis)
├── src/                 # Business logic — mirrors src/lib/**
│   ├── auth.js              (JWT + bcrypt)         ← src/lib/auth.ts
│   ├── authGuard.js         (scoped auth + rate limit) ← src/lib/authGuard.ts
│   ├── apiKeys.js           (scoped API keys)      ← src/lib/apiKeys.ts
│   ├── encryption.js        (PII AES-256-GCM, JWT secret) ← src/lib/encryption.ts
│   ├── rateLimit.js         (in-memory limiter)    ← src/lib/rateLimit.ts
│   ├── eventBus.js          (SSE broadcasting)     ← src/lib/eventBus.ts
│   ├── normalizer.js        (CSV/XLSX/JSON → leads)← src/lib/normalizer.ts
│   ├── chatbot.js           (AI chat)              ← src/lib/chatbot.ts
│   ├── marketing.js         (AI strategy)          ← src/lib/marketing.ts
│   ├── scoring.js           (10-factor scoring)    ← src/lib/scoring.ts (factor branch)
│   ├── liveSimulation.js    (live lead simulation) ← src/lib/liveSimulation.ts
│   ├── socialPipeline.js    (4-stage pipeline)     ← src/lib/socialPipeline.ts
│   ├── seedData.js          (demo leads)           ← src/lib/seedData.ts
│   ├── validation.js        (payload validation)   ← src/lib/validation.ts
│   └── db.js                (in-memory test store — REPLACES the database)
└── tests/
    └── smoke.js         # 35-check automated test (node tests/smoke.js)
```

## What was deliberately excluded, and why

| Production piece | Files | Reason it was excluded | What this harness uses instead |
| --- | --- | --- | --- |
| **Database** | `src/store/index.ts`, `src/lib/persistentStore.ts` | Backend should be provable without a storage backend | `src/db.js` — in-memory test store with the same API |
| **ML/AI model** | `src/lib/scoring.ts` (ONNX inference), `src/lib/tokenizer.ts`, `onnxruntime-node`, `model.onnx` | No model binary, no native dependency | `src/scoring.js` — factor-only scoring; base score `50.0`, exactly the production fallback when the model is unavailable |
| **Next.js** | `src/app/api/**` (route files) | Prove the logic without the framework | `routes/**` + `server.js` |
| **Frontend** | `src/app/**`, `src/components/**` | Only a *simple* test UI is needed | `frontend/index.html` (served by the server) |

Every other backend rule is preserved verbatim:
- JWT cookie + `Bearer slk_` API-key authentication with **scopes** (`leads:read`, `admin:full`, …)
- Rate limiting (login 10/min, register 5/min per IP; per-key limits)
- Upload caps (5 MB, 10,000 rows) and `.xls` rejection
- PII handling: emails/phones redacted to the AI, API-key hashes stored, AES-GCM helpers intact
- Same 120 s AI timeouts (so a slow free OpenRouter model has time to reply)

## How to run

```bash
# 1. install dependencies
npm install

# 2. configure (optional — a dev default JWT secret is used if absent)
copy .env.example .env      # Windows
cp .env.example .env        # macOS / Linux

# 3. start the server (API + test UI)
npm start
```

Then open **http://localhost:4010/** in a browser.

## Quick verification

```bash
node tests/smoke.js     # 35 automated checks against a spawned server
```

Optional: put a real `OPENROUTER_API_KEY` in `.env` to exercise the AI endpoints
(chat, marketing, LLM column mapping, reviews) with a live model. Without a key,
every AI endpoint returns the same deterministic fallback the production backend
uses when the key is missing.

## Endpoint cheat-sheet

| Method | Path | Auth scope | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | — | Create account (sets JWT cookie) |
| POST | `/api/auth/login` | — | Login (sets JWT cookie) |
| GET | `/api/auth/me` | cookie | Current user |
| POST | `/api/auth/logout` | — | Clear cookie |
| POST | `/api/seed` | admin | Seed demo leads |
| GET | `/api/leads` | `leads:read` | List leads (+`?name=&platform=&priority=&contacted=`) |
| PATCH | `/api/leads` | `leads:write` | Mark contacted |
| DELETE | `/api/leads?id=` | `leads:delete` | Delete a lead |
| GET | `/api/live-feed` | `analytics:read` | Dashboard snapshot |
| GET | `/api/events` | `analytics:read` | SSE real-time stream |
| GET/POST | `/api/mock-social` | `social:read`/`social:write` | Social posts / comment→lead |
| GET/POST | `/api/approvals` | `analytics:read`/`leads:write` | Consent approvals |
| POST | `/api/chat` | `chat:query` | AI lead assistant |
| POST | `/api/marketing` | `marketing:generate` | AI marketing strategy + tasks |
| POST | `/api/upload` | `leads:write` | Import CSV/XLSX/JSON |
| POST | `/api/reviews/generate` | `analytics:read` | Generate product reviews |
| POST | `/api/competitor-reviews` | `analytics:read` | Competitor analysis |
| GET/POST | `/api/social-analytics` | `social:read`/`social:write` | Mock influencer analytics |
| GET/POST | `/api/keys` | cookie | Manage API keys |
| PATCH/DELETE | `/api/keys/:id` | cookie | Update / revoke a key |

> Note: `cookie`-only routes (keys, seed) accept the JWT cookie, which is how the
> web UI authenticates. Scope enforcement applies to API keys (`Bearer slk_…`).
