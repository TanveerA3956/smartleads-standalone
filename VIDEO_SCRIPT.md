# VIDEO SCRIPT — "The SmartLeads BI Backend, Proven Standalone"
**Presenter:** Capstone student · **Audience:** Professor · **Target length:** 8–9 minutes

> Formatting notes: **[SCREEN]** lines tell you what to show, **>** lines are on-screen
> captions. Speak naturally; the bracketed timings are approximate.

---

## 0. Opening — What this video proves (0:00 – 0:45)

**> TITLE: "The SmartLeads BI Backend, Proven Standalone"**

Good day, Professor. In this video I want to show you that the **backend** of the
SmartLeads BI system — the part that is actually responsible for the business logic,
authentication, data import, scoring, and the AI features — is complete and works
correctly **on its own**, independent of the frontend, the database, and the machine-learning model.

**[SCREEN]** Show the `smartleads-standalone` folder tree.

You are looking at a **standalone copy of the backend**. It is a plain Node.js server,
only about a dozen files, that hosts the *exact same* business logic used in the full
production Next.js application. I created it for two reasons: first, to prove the
backend functions correctly in isolation, and second, to make testing and debugging
much simpler.

Over the next minutes I will:
1. Recap how the backend is organized in the production app;
2. Explain what I deliberately excluded and why that actually strengthens the proof;
3. Walk you through a **live demonstration** of every major backend feature; and
4. Run the **automated test suite**, thirty-five checks, all green.

---

## 1. How the backend is organized in production (0:45 – 2:15)

**> The backend = HTTP endpoints + business logic**

In the production application, the backend is composed of two layers.

**[SCREEN]** Show `src/app/api/**` route files and `src/lib/**` library files in the real project.

The first layer is the **HTTP endpoints** — the API routes. In Next.js these live under
`src/app/api`, and there are eighteen route files: authentication, leads, approvals,
chat, events, marketing, social, reviews, upload, seed, social analytics, competitor
reviews, and API-key management.

The second layer is the **business logic** in `src/lib`: JWT authentication with
bcrypt password hashing, scoped API keys, rate limiting, AES-256-GCM encryption for
personal data, a CSV and Excel importer, the ten-factor lead-scoring engine, the
social pipeline, the live simulation, and the two AI modules — the lead assistant and
the marketing strategist, both powered by an external model through OpenRouter.

**[SCREEN]** Diagram: Request → Route → Library → Response.

So, in a nutshell: a browser or client calls an endpoint, the route authenticates the
caller, the underlying library performs the work, and the response is returned. The
frontend just renders data; the **backend does everything that matters**.

That is the architecture I am about to demonstrate — with one important simplification,
which I will explain next.

---

## 2. What I excluded — and why the proof is stronger for it (2:15 – 3:45)

**> Excluded: the database · the ML model · the frontend framework**

I excluded three things on purpose, and each exclusion is a decision, not a limitation.

**[SCREEN]** Table: Production piece → Excluded → Replacement.

**First, the database.** The production app stores data in a persistent store built on
the local filesystem. For the standalone proof I replaced it with an **in-memory store**
that has the same interface — add, find, update, delete. Every database-dependent
behaviour still runs: seeded demo leads, CRUD operations, approvals, API-key storage,
audit logs. The store is not the interesting part of the backend; the **business rules
are**. And those rules run unchanged.

**Second, the machine-learning model.** In production, a small language model
distinguishes the "qualification" of a lead, but the heart of scoring is a
**ten-factor heuristic engine**: budget, authority, timeline, need, industry fit, and
so on. In the standalone copy I keep the full factor engine, and the base score is
fixed at 50.0 — which is exactly the value the production system falls back to when
the model binary is not present. So what you see here is identical to what production
does in that same situation.

**Third, the frontend.** I did not need the full React application to prove the
backend. Instead, the server hosts a **simple test page** — one HTML file — that lets
me click through every feature. That keeps the demo focused on the backend, not the
pixels.

One more thing I kept **verbatim**: the rules. Password hashing, JWT cookies,
per-scope API keys, rate limits, the five-megabyte upload cap, row limits, redaction
of personal data before it reaches the AI, and the 120-second AI timeouts — all of
these are copied directly from production.

---

## 3. Starting the server (3:45 – 4:15)

**> npm install → npm start**

**[SCREEN]** Terminal: `npm install`, then `npm start`. Show output `Server listening on http://localhost:4010`.

Let me start it. Two commands: install the dependencies, and start the server. The
server binds to port 4010, and in the log you can see it is up. Notice it did not need
any external service — no cloud database, no model download, no environment secrets
beyond a local test secret. This is the entire backend, running on a clean machine.

---

## 4. Live demonstration (4:15 – 7:15)

**> The frontend test page**

**[SCREEN]** Browser opens `http://localhost:4010/`. Title: "SmartLeads BI — Standalone Backend Test".

I will now go through the features in the same order a real user would encounter them.

### 4.1 Authentication (4:15 – 4:45)
**[SCREEN]** Click "Register", enter a name, email, password. Then click "Who am I?".

I register a new account. The backend hashes the password with **bcrypt** and sets a
signed **JWT** in a cookie. Clicking "Who am I?" calls the `/api/auth/me` endpoint,
which decodes that cookie and returns my identity — proof that authentication works
end to end. If I register the same email again, the backend correctly rejects it as a
duplicate.

### 4.2 Demo data and the lead list (4:45 – 5:15)
**[SCREEN]** Click "Seed demo data", then "Load leads". Point at the priority badges.

I seed ten realistic leads. The lead list endpoint returns them with a computed
**lead score and priority tier** — the ten-factor engine at work. The filters on the
right are implemented server-side: I can filter by name, platform, priority, or
contacted status, and the backend performs the filtering, not the browser.

### 4.3 The social pipeline (5:15 – 5:45)
**[SCREEN]** Click "Publish social post", wait, then "Post comment → scored lead". Show the new row appear.

This is one of my favourite parts. I publish a social post through the mock-social
endpoint, then post a comment on it. The **four-stage social pipeline** kicks in:
the comment is fetched, inspected for buying intent, matched to a platform account,
and **converted into a brand-new scored lead** — which now appears in the lead list
and, at the same time, is broadcast over the real-time feed.

### 4.4 Real-time events — Server-Sent Events (5:45 – 6:10)
**[SCREEN]** The "Live events" panel. Publish another social post and watch a new event appear instantly.

The live panel subscribes to `/api/events`, a **Server-Sent Events stream**. When any
lead event occurs, the backend pushes it to every connected client in real time. No
polling — the server initiates the data. This is the mechanism behind the production
dashboard's live updates.

### 4.5 Upload and import (6:10 – 6:35)
**[SCREEN]** Choose `sample-leads.csv`, click "Upload & import", show the import summary and the auto-mapping.

Next, data import. I upload a CSV file. The normalizer reads it, auto-detects the
columns, and maps them onto the lead schema. The response shows how many rows were
imported and how many were rejected. If I try to upload a file over five megabytes,
the backend rejects it with a 413 status — the size guard is enforced.

### 4.6 AI features (6:35 – 7:15)
**[SCREEN]** Chat: type "What should I prioritize today?" Show the answer. Then Marketing: "Launch campaign for coffee shops".

Finally, the AI. With no OpenRouter key configured, the chat endpoint still answers —
it uses the same **deterministic fallback** the production backend uses when a key is
missing. With a key present in the environment, these same calls go to a real model
through OpenRouter, with a 120-second timeout so the free tier has time to respond.
The marketing endpoint returns a full strategy **and** assigns concrete follow-up
tasks. Even the reviews and competitor-analysis endpoints return structured results.
This demonstrates that the AI layer degrades gracefully and never bricks the system.

---

## 5. API keys and scope enforcement (7:15 – 7:45)

**> Scoped API keys — real security behaviour**

**[SCREEN]** Create a key with scope `leads:read`. Copy the token. In the "Test API key" box show it hitting `/api/leads` and returning 200.

Authentication is not only about the browser cookie. The backend also supports
**scoped API keys** for external integrations. I create a key with the `leads:read`
scope. When I send that key as a `Bearer` token to the leads endpoint, it is accepted;
an invalid key is rejected; and if I had tried a write operation with a read-only key,
the backend would return 403. I can rename or revoke a key at any time, and the
stored hash is invalidated immediately.

---

## 6. The automated test suite (7:45 – 8:30)

**> 35 / 35 checks passed**

**[SCREEN]** Terminal: `node tests/smoke.js`. Let it run; pause on the summary.

To make this proof reproducible, I wrote an automated test suite. It starts the
server on its own port and runs **thirty-five checks**: registration, duplicate
rejection, login, lead CRUD, filtering, the social pipeline, approvals, CSV import,
the oversize-upload rejection, every AI fallback, API-key scoping, and unknown-route
handling. Let me run it.

**[SCREEN]** Output scrolls; end on `Result: 35/35 checks passed`.

Thirty-five out of thirty-five passed. That is a machine-checked guarantee that the
backend behaves as designed — no human judgment needed.

---

## 7. Conclusion (8:30 – 8:45)

**> The backend is real, isolated, and tested**

To summarise: the SmartLeads BI backend is not a mock-up. It is real business logic
that I have now proven in three independent ways — by architecture, where each
production module maps directly to a standalone counterpart; by demonstration, where
every feature worked live; and by automation, where thirty-five automated checks all
passed. The same code, the same rules, the same fallbacks — running on a plain Node
server with no external dependencies.

Thank you for your time. I am happy to answer any questions or run any endpoint you
would like to see.

---

## Appendix — speaking-time budget

| Section | Time |
| --- | --- |
| 0. Opening | 0:00 – 0:45 |
| 1. Production architecture | 0:45 – 2:15 |
| 2. Exclusions and why | 2:15 – 3:45 |
| 3. Starting the server | 3:45 – 4:15 |
| 4. Live demo (auth, leads, social, SSE, upload, AI) | 4:15 – 7:15 |
| 5. API keys and scopes | 7:15 – 7:45 |
| 6. Automated test suite | 7:45 – 8:30 |
| 7. Conclusion | 8:30 – 8:45 |

Total narration ≈ **8 minutes 45 seconds** (target 8–9, comfortably ≥ 8).
