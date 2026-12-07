# Shadowbox backlog

Every ticket for the current phase: who owns it, what it needs first, and where it stands. For phases and gates, see [ROADMAP.md](ROADMAP.md). For how the parts fit together, see [ARCHITECTURE.md](ARCHITECTURE.md).

> **Now:** Phase 1, setup and skeleton (Dec 7 to 13). **Next gate:** Dec 14, a typed round of the sample case works end to end on the live URL. **On track.**

**State:** ⬜ To do · 🔨 Doing · 👀 In review · ✅ Done · ⏳ Waiting · 🚫 Blocked
**🎯 Gate 1 path:** do these first. Everything else can slip into next week without missing the gate.
**Size:** S = a few hours · M = about a day · L = two days or more

**Ground rules**
- One ticket at a time per person.
- Every code ticket is one small pull request on its own branch (`fe/SB-n-...`, `ai/SB-n-...`, `kasra/SB-n-...`) that says how it was tested. It is done when it is reviewed and squash-merged into `main`.
- Screens are phone first, work with a keyboard, have labels and pass contrast checks.
- Anything that touches prompts, scoring or copy keeps our three rules: practice, never advice; clarity, not case strength; private by default.

## Phase 1 at a glance

| Lane | Owner | Tickets | 🎯 | Done |
|---|---|---|---|---|
| 🧭 Setup and coordination | Mahyar | 7 | 6 | 0 of 7 |
| 📋 Hackathon admin | Mahyar | 2 | 0 | 0 of 2 |
| ☁️ Hosting | Mahyar | 4 | 4 | 0 of 4 |
| 🤖 AI | Mahyar | 5 | 5 | 0 of 5 |
| 🎨 Front end | Mahyar | 7 | 4 | 0 of 7 |
| 🗄️ Backend and data | Kasra | 8 | 6 | 0 of 8 |
| 📣 Sample files and testers | Kasra | 2 | 1 | 0 of 2 |
| **Total** | | **35** | **26** | **0 of 35** |

## Who waits on whom

| Who waits | What they need | Ticket | From | Due |
|---|---|---|---|---|
| Kasra, to start at all | Repo access | SB-4 | Mahyar | Dec 7 |
| Kasra, for stubs and routes | Signed API contract | SB-5 | Mahyar and Kasra | Dec 8 |
| Kasra, for stubs, tables and sign-in | Scaffolded app | SB-11 | Mahyar | Dec 8 |
| Kasra, for rounds and turns | AI module with canned replies | SB-14 | Mahyar | Dec 9 |
| Kasra, for guest mode | Sample seed, `sample/seed.json` | SB-15 | Mahyar | Dec 10 |
| Mahyar, for the evidence reader | Six sample files | SB-34 | Kasra | Dec 9 |
| Mahyar, for every screen with data | Route stubs | SB-27 | Kasra | Dec 9 |
| Mahyar, for the Gate 1 round | Guest mode; rounds and turns | SB-29, SB-31 | Kasra | Dec 11; Dec 12 |

Kasra can start SB-26 (masking) and SB-34 (sample files) as soon as he has repo access. Neither needs anything else.

---

## 🧭 Mahyar · Setup and coordination

| State | ID | Task | Size | Needs | Due | Done when |
|---|---|---|---|---|---|---|
| ⬜ | SB-1 | 🎯 Set up the local repo | S | none | Dec 7 | `main` branch; commit author checked; local commit hooks installed |
| ⬜ | SB-2 | 🎯 First commit and public GitHub repo | S | SB-1 | Dec 7 | README, ARCHITECTURE, ROADMAP, BACKLOG and LICENSE pushed to `mahyar-jbr/shadowbox`, public; the commit shows Mahyar's account; every diagram renders on GitHub |
| ⬜ | SB-3 | 🎯 Worktrees for front-end and AI work | S | SB-2 | Dec 7 | `wt-fe/` and `wt-ai/` exist on their own branches; `main` stays in the main checkout |
| ⏳ | SB-4 | 🎯 Invite Kasra (`kasrabshz`) to the repo | S | SB-2 | Dec 7 | Kasra has accepted and can push a `kasra/` branch |
| ⬜ | SB-5 | 🎯 API contract in `api/contract.ts` | M | SB-2, SB-4 | Dec 8 | Types for every route in ARCHITECTURE section 8, with the proposed changes and `GET /cases`; decides whether the hearing logic (phase order, who speaks next) lives in the AI module or the routes; Mahyar and Kasra both sign off |
| ⬜ | SB-6 | Phase 2 backlog | S | none | Dec 12 | Phase 2 tickets here, in the same format; the Nova guard check, the 50-prompt test set and rate limits are scheduled before wave 1 testers on Dec 16 |
| ⬜ | SB-7 | 🎯 Gate 1 check | S | all 🎯 | Dec 14 | A typed round of the sample case runs on the production URL, from timeline to replies; the result is in the ROADMAP status line; a miss is flagged the same day with its cut |

## 📋 Mahyar · Hackathon admin

| State | ID | Task | Size | Needs | Due | Done when |
|---|---|---|---|---|---|---|
| ⬜ | SB-8 | Read the hackathon Rules page | S | none | Dec 7 | We know Canada can enter and how teams work; noted in ROADMAP |
| ⏳ | SB-9 | Add Kasra to the Builder Center team | S | Kasra shows in team search | Dec 10 | Kasra is listed on our team |

## ☁️ Mahyar · Hosting

| State | ID | Task | Size | Needs | Due | Done when |
|---|---|---|---|---|---|---|
| ⬜ | SB-10 | 🎯 Install the Amplify skill in the AWS Agent Toolkit | S | SB-3 | Dec 7 | Command output and a screenshot in `docs/proof/`, with no account IDs or keys visible; the exact skill name noted |
| ⬜ | SB-11 | 🎯 Scaffold the Gen 3 full-stack app | M | SB-10 | Dec 8 | Runs locally on the Mac mini; TypeScript, lint and one test command work; folder layout noted in ARCHITECTURE; README "Run it yourself" updated |
| ⬜ | SB-12 | 🎯 Check every "to verify" Gen 3 fact | M | SB-10 | Dec 8 | Each row of ARCHITECTURE section 14 marked confirmed or wrong, with a source; Basic plan quotas first; anything wrong flagged the same day |
| ⬜ | SB-13 | 🎯 Deploy preview and production | M | SB-11 | Dec 9 | A push to `main` deploys production; pull requests deploy to a preview (one each, or a shared one if that's all Gen 3 offers); `/health` answers 200 on the live URL; rollback steps in ARCHITECTURE section 11 |

## 🤖 Mahyar · AI

| State | ID | Task | Size | Needs | Due | Done when |
|---|---|---|---|---|---|---|
| ⬜ | SB-14 | 🎯 AI module skeleton | S | SB-5, SB-11 | Dec 9 | `ai/` exports `readEvidence`, `reply`, `score` and `guard` with the contract's types, returning canned data; one real Nova 2 Lite call works; every call logs tokens and latency, never text |
| ⬜ | SB-15 | 🎯 Evidence reader | M | SB-14, SB-34 | Dec 10 | All six sample files read into title, date, summary, masked text and events, each in under 10 s; the hydro bill's account number comes out as `[hidden]`; output saved as `sample/seed.json` |
| ⬜ | SB-16 | 🎯 T6 question bank v1 | M | SB-3 | Dec 10 | JSON for all six phases plus the other side's responses; every item has a public source; a test checks the format |
| ⬜ | SB-17 | 🎯 Adjudicator and other-side replies | M | SB-14, SB-16 | Dec 12 | `reply()` asks one bank question at a time, in role, under 40 words, using only case facts; a helper builds the case summary from the approved timeline; phases move in order; valid JSON on 20 test turns |
| ⬜ | SB-18 | 🎯 Guard v1: fast rules | S | SB-14 | Dec 12 | Advice, outcome and distress messages get the exact referral or crisis copy without calling Nova; 10 tests pass. The Nova check and the 50-prompt set come in Phase 2 |

## 🎨 Mahyar · Front end

| State | ID | Task | Size | Needs | Due | Done when |
|---|---|---|---|---|---|---|
| ⬜ | SB-19 | 🎯 Design basics | S | SB-3 | Dec 8 | Colors, type and spacing picked and passing WCAG AA contrast; styles for the two AI speakers; a tokens file and a short note in `docs/` |
| ⬜ | SB-20 | 🎯 App shell and landing | M | SB-11, SB-19 | Dec 9 | Phone-first layout; footer copy on every screen; landing with **Try the sample case** and **Start my own**; How it works, Free legal help and Privacy pages |
| ⬜ | SB-21 | 🎯 Timeline screen | M | SB-20, SB-27 | Dec 10 | Events by date with exhibit numbers; edit, delete, add; **Looks right** saves; works for the sample case against stubs |
| ⬜ | SB-22 | 🎯 Typed rehearsal screen | L | SB-20, SB-27 | Dec 12 | Two speaker cards, typed box, captions, timer, exhibit drawer, current phase; shows several replies per turn; referral and crisis cards; pause, and End round (the score comes in Phase 2) |
| ⬜ | SB-23 | Consent and new case screens | S | SB-20, SB-27 | Dec 13 | Exact consent copy and checkbox; no path to upload without consent; type, hearing date and title create a case |
| ⬜ | SB-24 | Evidence upload screen | M | SB-23 | Dec 13 | Drag and drop and phone camera; progress and status per file; masking notice; a wrong type or a file over 10 MB is refused with a plain message; real uploads once SB-33 lands |
| ⬜ | SB-25 | Sign-in screen | S | SB-20, SB-32 | Dec 13 | Email sign-in and sign-out work; signed-out users can still open the sample case |

## 🗄️ Kasra · Backend and data

| State | ID | Task | Size | Needs | Due | Done when |
|---|---|---|---|---|---|---|
| ⬜ | SB-26 | 🎯 Masking module | S | SB-4 | Dec 9 | SIN-like, card-like (Luhn) and bank-account-like numbers become `[hidden]`; unit tests for each, and for phone numbers and dates that must stay |
| ⬜ | SB-27 | 🎯 Route stubs with fake data | M | SB-5, SB-11 | Dec 9 | Every contract route returns contract-shaped fake data, locally and on the preview, and the front end can call it |
| ⬜ | SB-28 | 🎯 Postgres tables and real `/health` | S | SB-5, SB-11 | Dec 10 | Migrations create cases, exhibits, events, rounds, turns and metrics as signed off in SB-5, on preview and production; `/health` returns the version and a real database check |
| ⬜ | SB-29 | 🎯 Guest mode and the sample case | M | SB-15, SB-28 | Dec 11 | `POST /guest` returns a token and the guest's own copy of the sample case from `sample/seed.json`; guest copies are set to delete after 24 hours |
| ⬜ | SB-30 | 🎯 Case and timeline routes | M | SB-28 | Dec 11 | `POST /cases` (consent required), `GET /cases`, `GET /cases/:id`, `PATCH /cases/:id` and `PUT /cases/:id/timeline`; every route checks the case belongs to the caller |
| ⬜ | SB-31 | 🎯 Rounds and turns | L | SB-14, SB-26, SB-28 | Dec 12 | `POST /rounds` and `POST /turn`: guard in, next speaker by phase, `ai.reply`, guard out, turns masked and saved, `replies` returned; uses the real reply and guard once SB-17 and SB-18 merge |
| ⬜ | SB-32 | Better Auth sign-in | M | SB-11 | Dec 12 | Email sign-up, sign-in and sign-out; the session is checked on every signed-in route |
| ⬜ | SB-33 | Evidence upload and read routes | M | SB-14, SB-26, SB-32 | Dec 13 | `POST /evidence/upload-url` gives a 5-minute link in the user's own folder, with type, size and count checks; `POST /evidence/:exhibitId/read` saves masked text and events |

## 📣 Kasra · Sample files and testers

| State | ID | Task | Size | Needs | Due | Done when |
|---|---|---|---|---|---|---|
| ⬜ | SB-34 | 🎯 Six sample evidence files | S | SB-4 | Dec 9 | Real images and PDFs for Sam Rivera's case, dated Nov 3 to Dec 2, 2026: two texts, a thermostat photo, an email, a city notice and a hydro bill with a fake account number; no real logos, agencies or company names; in `sample/` |
| ⬜ | SB-35 | Line up wave 1 testers | M | none | Dec 13 | Sign-up message approved by Mahyar; at least 4 people (12 rounds) booked for Dec 16 to 21 |

---

## ✅ Done

| State | Item | Closed |
|---|---|---|
| ✅ | Phase 0: README, ARCHITECTURE and ROADMAP written and agreed | Dec 7 |
