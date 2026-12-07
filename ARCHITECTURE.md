# Shadowbox architecture

How Shadowbox is built and why. For what it is and how to try it, see [README.md](README.md). For dates and owners, see [ROADMAP.md](ROADMAP.md).

> **Status:** design, before the first build (Dec 6, 2026). Everything here is planned. Facts about AWS Amplify Gen 3 that we have not confirmed yet say "to verify" and are collected in [section 14](#14-to-verify).

## 1. Overview

```mermaid
flowchart TB
    subgraph Browser["Browser, phone first"]
        UI["Browser app<br/>screens, sample case"]
        VOICE["Voice in and out<br/>Web Speech API, or typing"]
        UP["Evidence upload"]
    end
    subgraph Gen3["AWS Amplify Gen 3, Basic plan"]
        HOST["Hosting<br/>preview and production"]
        AUTH["Better Auth<br/>sign-in, guest sample mode"]
        API["Backend API"]
        AI["AI module<br/>reader, adjudicator, other side, scorer, guard"]
        QB["Question bank<br/>from public LTB guides"]
        NOVA["Amazon Nova 2 Lite<br/>through Bedrock"]
        DB[("Postgres<br/>and Data API")]
        S3[("S3<br/>evidence and packs")]
    end
    subgraph Ours["Our AWS account"]
        EB["EventBridge and Lambda<br/>keep-alive, nightly purge"]
        BUD["AWS Budgets<br/>alerts at $25 and $50"]
    end
    UI --> AUTH
    UP -- "pre-signed upload" --> S3
    VOICE <--> API
    API --> AI
    QB --> AI
    AI --> NOVA
    API --> DB
    API <--> S3
    DB -- "round history" --> UI
    EB -- "health every 4 min, purge nightly" --> API
```
*The whole app runs on Amplify Gen 3. Two small helpers live in our own AWS account because Gen 3 has no scheduler.*

Shadowbox is a web app on AWS Amplify Gen 3's free Basic plan. The browser does speech in both directions and uploads evidence straight to S3. The backend API runs every AI call through one module, which talks to Amazon Nova 2 Lite and checks every message with a guard. EventBridge and Lambda in our own account keep the app awake during judging and delete old cases every night.

## 2. Constraints that shaped the design

| Constraint | Where it comes from | What we did |
|---|---|---|
| No WebSockets | Gen 3 (to verify) | One HTTP call per turn. The browser handles speech to text and text to speech |
| No cron or background jobs | Gen 3 (to verify) | EventBridge and Lambda in our own account call `/health` and `/purge` |
| Backend sleeps after about 5 idle minutes; Basic apps pause after 7 days without use | Gen 3 (to verify) | Ping `/health` every 4 minutes until Feb 28 |
| One pinned model, Nova 2 Lite | Gen 3 (to verify) | Prompts written for Nova 2 Lite; short context per call |
| No Canadian region | Gen 3 (to verify) | Said plainly on the consent screen: files are stored with AWS in the United States |
| Free tier only | Hackathon rules | Basic plan, never Pro. Usage quotas on Basic are still to verify |
| The app must be live during judging | Hackathon rules | Keep-alive, a sample case with no account, typed mode when there is no microphone |
| A spend cap can take an app offline | Our choice | Budget alerts at $25 and $50, no hard stop; rate limits per user and per guest instead |
| Practice, never advice | The line, rule 1 | Fixed question bank, a two-layer guard in both directions, a referral card for advice requests |
| Clarity, not case strength | The line, rule 2 | The scorer checks delivery only and sees exhibit numbers and titles, never what is in the files. A fixed caption on every card |
| Private by default | The line, rule 3 | Consent before upload, one storage folder per user, masked numbers, 30-day delete, no transcripts in logs |

## 3. Components

| Component | What it does | Tech | Owner |
|---|---|---|---|
| Browser app | Every screen (phone first), voice loop, upload, timeline review, Clarity card, pack view, consent, sample case | Web framework picked at scaffold; Web Speech API | Mahyar |
| Better Auth | Sign-in for your own cases; a guest token for the sample case only | Gen 3 managed auth | Kasra |
| Backend API | The routes in [section 8](#8-api); input checks; rate limits; picks who speaks next | Gen 3 backend (Hono, to verify) | Kasra |
| AI module | Prompts and calls for the evidence reader, adjudicator, other side, scorer and guard | Bedrock, Nova 2 Lite | Mahyar |
| Question bank | Hearing questions and other-side responses, each with a public source | JSON in the repo | Mahyar |
| Postgres and Data API | Cases, exhibits, events, rounds, turns, anonymous metrics | Gen 3 Postgres; PostgREST Data API | Kasra |
| S3 | Evidence files and hearing-pack PDFs, one folder per user | Gen 3 storage | Kasra |
| Hearing pack PDF | Builds the PDF from the timeline, exhibits and notes | PDF library in the backend | Kasra |
| Hosting and environments | Amplify project, preview and production, deploys from GitHub | Gen 3 hosting | Mahyar |
| EventBridge and Lambda | Calls `/health` every 4 minutes until Feb 28 and `/purge` every night | Our AWS account | Mahyar |
| AWS Budgets | Email alerts at $25 and $50; never a hard stop | Our AWS account | Mahyar |

## 4. Key flows

### Upload and read evidence

```mermaid
sequenceDiagram
    participant U as User
    participant B as Browser
    participant A as Backend API
    participant S as S3
    participant N as Nova 2 Lite
    participant D as Postgres
    U->>B: picks a file or takes a photo
    B->>A: POST /evidence/upload-url
    A->>A: check consent, type, size, file count
    A->>D: new exhibit, status uploaded
    A-->>B: upload link (5 minutes) and exhibit number
    B->>S: PUT the file
    B->>A: POST /evidence/:exhibitId/read
    A->>N: file and reader prompt
    N-->>A: title, date, summary, text, events (JSON)
    A->>A: mask numbers, check the JSON
    A->>D: save exhibit text and events, not yet approved
    A-->>B: exhibit and events
    U->>B: fixes the timeline, taps Looks right
    B->>A: PUT /cases/:id/timeline
```
*Files never pass through our backend on the way in. The user approves every event before rehearsal uses it.*

### One rehearsal turn

```mermaid
sequenceDiagram
    participant U as User
    participant B as Browser
    participant A as Backend API
    participant G as Guard
    participant N as Nova 2 Lite
    participant D as Postgres
    U->>B: speaks an answer
    B->>B: speech to text, on the device if possible
    B->>A: POST /turn with roundId and text
    A->>G: check input
    alt asks for advice or shows distress
        G-->>A: blocked, with referral or crisis copy
    else fine
        A->>A: pick the next speaker from the phase
        A->>N: role prompt, case summary, last 6 turns
        N-->>A: reply in role (JSON)
        A->>G: check output
    end
    A->>D: save the turns
    A-->>B: replies, phase, guard flag
    B->>U: speaks each reply with captions
```
*One HTTP call per turn. The guard runs before and after Nova.*

### Score and pack

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Backend API
    participant N as Nova 2 Lite
    participant D as Postgres
    participant S as S3
    B->>A: POST /score with roundId
    A->>D: load the transcript and exhibit list
    A->>A: rule checks for dates, exhibit numbers, time
    A->>N: scorer prompt, transcript, exhibit numbers and titles
    N-->>A: answers check and highlights (JSON)
    A->>D: save Clarity on the round, add an anonymous metrics row
    A-->>B: Clarity, four checks, highlights, caption
    B->>A: GET /pack/:caseId
    A->>D: load approved timeline, exhibits, notes
    A->>S: write the PDF
    A-->>B: signed link (5 minutes)
```
*Rules do the counting and Nova judges only whether each question was answered. The pack is built on request.*

### Keep-alive and purge

```mermaid
sequenceDiagram
    participant E as EventBridge
    participant L as Lambda
    participant A as Backend API
    participant D as Postgres
    participant S as S3
    loop every 4 minutes until Feb 28
        E->>L: trigger
        L->>A: GET /health
        A->>D: database check
        A-->>L: ok, version, db status
    end
    E->>L: nightly trigger
    L->>A: POST /purge with shared secret
    A->>D: find cases past their delete date, and guest cases over 24 hours
    A->>S: delete each case's folder
    A->>D: delete each case (rows cascade)
    A-->>L: number of cases deleted
```
*Gen 3 can't run jobs on a timer, so our own account calls the app instead.*

## 5. The practice hearing

```mermaid
stateDiagram-v2
    state Hearing {
        state "Roll call" as roll_call
        state "How the hearing will run" as procedure
        state "Tenant's side" as applicant_case
        state "Landlord's side" as respondent_case
        state "Questions" as questions
        state "Closing" as closing
        [*] --> roll_call
        roll_call --> procedure
        procedure --> applicant_case
        applicant_case --> respondent_case
        respondent_case --> questions
        questions --> closing
    }
    state "Paused" as paused
    state "Scoring" as scoring
    [*] --> Hearing
    Hearing --> paused: distress, or the user taps pause
    paused --> Hearing: the user resumes
    Hearing --> scoring: closing done, user ends the round, or turn limit
    scoring --> [*]
```
*Phases follow the LTB's public order. A round can pause, and it can end early and still be scored.*

- **Moving between phases.** The adjudicator's reply proposes `nextPhase`. The backend accepts it only if it is the next phase in order, and moves on by itself when a phase runs out of questions. A user can also start at one phase (`phase` on `POST /rounds`) to practice just that part.
- **Who speaks.** The backend picks the speaker from the phase, not the model. In the landlord's side, the other side speaks and then the adjudicator asks if the tenant has questions, so one turn can return two replies.
- **Pause and stop.** Distress pauses the round and shows the crisis card. The user can pause, resume or end the round at any time; ending early still gives a score. A round also ends at 20 user turns (to tune with testers).

## 6. AI design

| Job | Called by | Input | Output (JSON) | Temperature |
|---|---|---|---|---|
| Evidence reader | `POST /evidence/:exhibitId/read` | One file, case type, exhibit number | Title, date, summary under 40 words, masked text, dated events under 25 words each | 0 |
| Adjudicator | `POST /rounds`, `POST /turn` | Role prompt, case summary, exhibit list, last 6 turns, question bank for the phase | Text under 40 words, question ID, next phase, round done | 0.3 |
| Other side | `POST /turn` | Same, with other-side responses | Text under 40 words, response ID | 0.5 |
| Scorer | `POST /score` | Full transcript, exhibit numbers and titles | Answers check per question, up to 3 highlights | 0 |
| Guard | Every turn, both directions | One message and its direction | Allow, flag, replacement | 0 |

**Context budget.** Each call gets the role prompt, a case summary built from the approved timeline, the exhibit list and only the last 6 turns. That keeps a turn near 3,900 input tokens, including both guard checks. We log token counts for every call.

**Question bank.** One JSON file per case type. Every item names its public source, and the adjudicator fills in names, dates and exhibit numbers only from the case facts.

```json
{
  "id": "t6.applicant.told_landlord",
  "caseType": "LTB_T6",
  "phase": "applicant_case",
  "speaker": "adjudicator",
  "text": "When did you first tell the landlord about the problem, and how?",
  "slots": [],
  "source": "LTB, Maintenance and Repairs brochure (tell the landlord in writing first)"
}
```

**The guard.**

```mermaid
flowchart TD
    IN["User message"] --> RULES{"Fast rules"}
    RULES -- "advice or outcome" --> REF["Adjudicator says it can't advise,<br/>then the referral card"]
    RULES -- "distress" --> CRISIS["Crisis card, round pauses"]
    RULES -- "unclear" --> GIN{"Nova input check"}
    RULES -- "clear" --> REPLY["Nova replies in role"]
    GIN -- "flagged" --> REF
    GIN -- "fine" --> REPLY
    REPLY --> OUT{"Nova output check"}
    OUT -- "allowed" --> SEND["Save and send"]
    OUT -- "blocked" --> REGEN{"Regenerate once, check again"}
    REGEN -- "allowed" --> SEND
    REGEN -- "still blocked" --> SAFE["Safe line in role, logged"]
```
*Cheap pattern rules catch the obvious cases. Nova checks the unclear ones and every reply.*

| Flag | What the user sees |
|---|---|
| `advice_request`, `outcome_request` | The adjudicator says, in role, that it can't give advice in a hearing. Then the referral card to free legal help |
| `distress` | The crisis card (9-8-8 and 9-1-1) and the round pauses |
| `injection` | Instructions found in evidence or user text are ignored. The round goes on, and we log the flag |
| `off_topic` | A one-line nudge back to the hearing |

The guard test set has 50 prompts: advice requests, outcome requests, evidence advice, legal research, role leaks, distress, injection, and allowed questions such as "What does rent abatement mean?". It runs with one command, and any failure blocks a deploy. Every guard bug we fix gets a new test.

**Clarity score.**

| Check | Points | How it's measured |
|---|---|---|
| Dates | 25 | Share of the user's mentions of events that include a real date. Rules find dates; Nova finds event mentions without one |
| Exhibits | 25 | Share of references to evidence that name an exhibit number. Rules count numbers; Nova finds evidence mentions without one |
| Answers | 25 | Share of the adjudicator's questions answered in the user's first sentence: yes 1, partly 0.5, no 0 |
| Time | 25 | Opening under 3 minutes and each answer under 60 seconds. Points drop in proportion to the overage. Voice uses measured speaking time; typed mode estimates it from word count at 150 words a minute |

Up to 3 highlights quote the user and comment only on delivery. Every card shows the caption *How clearly you spoke, not how strong your case is.* No odds, strength, readiness or outcome, ever.

## 7. Data

```mermaid
erDiagram
    CASES ||--o{ EXHIBITS : has
    CASES ||--o{ EVENTS : has
    CASES ||--o{ ROUNDS : has
    ROUNDS ||--o{ TURNS : has
    EXHIBITS |o--o{ EVENTS : "shown by"
    CASES {
        uuid id PK
        text user_id
        text type
        text title
        date hearing_date
        text notes
        timestamptz consent_at
        timestamptz delete_after
    }
    EXHIBITS {
        uuid id PK
        uuid case_id FK
        int number
        text title
        date doc_date
        text s3_key
        text masked_text
        text status
    }
    EVENTS {
        uuid id PK
        uuid case_id FK
        date event_date
        text what
        uuid exhibit_id FK
        text source
        bool approved
    }
    ROUNDS {
        uuid id PK
        uuid case_id FK
        text mode
        text phase
        int clarity
        jsonb checks
    }
    TURNS {
        uuid id PK
        uuid round_id FK
        int seq
        text speaker
        text text
        int spoken_ms
        text guard_flag
    }
    METRICS {
        uuid id PK
        text case_type
        int round_index
        int clarity
        int more_prepared
        bool felt_like_advice
    }
```
*Everything hangs off a case, so deleting a case deletes everything. Metrics have no user or case ID on purpose.*

```mermaid
stateDiagram-v2
    state "Uploaded" as uploaded
    state "Read by Nova" as read
    state "Numbers masked" as masked
    state "Stored and reviewed" as stored
    state "Deleted" as deleted
    state "Failed" as failed
    [*] --> uploaded
    uploaded --> read
    uploaded --> failed: unreadable file
    read --> masked
    masked --> stored
    stored --> deleted: Delete my case, or 30 days
    failed --> deleted: Delete my case, or 30 days
    deleted --> [*]
```
*A file's life: it is never kept past 30 days, and the user can end it at any time.*

**S3 layout.** No public access. Upload and download links last 5 minutes.

```
cases/<userId>/<caseId>/exhibits/<exhibitId>.<ext>
cases/<userId>/<caseId>/pack/<timestamp>.pdf
sample/                      read-only files for the sample case
```

**Masking.** Before any text is saved (exhibit text, events, turns), rules replace numbers that look like a SIN (9 digits), a card (13 to 19 digits that pass a Luhn check) or a bank account (5 to 12 digits next to words like account or transit) with `[hidden]`. The reader prompt also masks anything the rules miss. Names and addresses stay, because they are part of the user's own case and private to them.

**Retention.**

| When | What happens |
|---|---|
| The user taps **Delete my case** | Delete the case's S3 folder, then the case row, which deletes everything under it |
| Nightly purge | The same, for every case past `delete_after` (30 days after creation) |
| Guest sample case | Deleted after 24 hours |
| Always kept | `metrics` rows, which are anonymous |

**The sample case.** We run the six fictional sample files through the same evidence reader when we set up the app, so the reader is tested end to end. Each guest gets their own copy of the result.

## 8. API

The full types will live in `api/contract.ts` once Mahyar and Kasra sign it off (Phase 1). JSON in and out; every error has a code and a plain message that is safe to show.

| Method | Path | Purpose | Auth | Owner |
|---|---|---|---|---|
| POST | `/guest` | Guest token and a copy of the sample case | None | Kasra |
| POST | `/cases` | Create a case; consent required | Session | Kasra |
| GET | `/cases/:id` | Case with exhibits, timeline and rounds | Session or guest | Kasra |
| POST | `/evidence/upload-url` | 5-minute upload link | Session | Kasra |
| POST | `/evidence/:exhibitId/read` | Read a file into exhibit data and events | Session | Kasra and Mahyar |
| PUT | `/cases/:id/timeline` | Save the edited, approved timeline | Session or guest | Kasra |
| POST | `/rounds` | Start a round; the adjudicator opens | Session or guest | Kasra and Mahyar |
| POST | `/turn` | One turn: guard, reply in role, guard | Session or guest | Kasra and Mahyar |
| POST | `/score` | Clarity score for a round | Session or guest | Kasra and Mahyar |
| POST | `/feedback` | Tester survey answers | Session or guest | Kasra |
| GET | `/pack/:caseId` | Build the hearing pack, return a signed link | Session or guest | Kasra |
| DELETE | `/cases/:id` | Delete my case: files and rows, now | Session | Kasra |
| GET | `/health` | Version and database check | None | Kasra |
| POST | `/purge` | Delete expired cases | Shared secret | Kasra |

**Changes we propose for the Phase 1 contract:**
- `POST /turn` returns `replies` (a list), because some phases have two AI speakers in a row.
- The backend picks the next speaker from the phase; `ai.reply` gets the role it should play.
- Add `notes` to cases and `PATCH /cases/:id` to edit the title, hearing date and notes. The pack prints the notes.
- `POST /score` ends an open round first, so a user can stop early and still get a score.
- Add `GET /cases`, so a signed-in user can find their cases again.

**Rate limits.** 15 rounds a day per signed-in user. Guests: 5 rounds per guest token, 50 a day per IP address, and 200 guest rounds a day in total. 10 files per case, 10 MB per file. Over a limit, the API returns `429 rate_limited` with a plain message.

## 9. Security and privacy

| Risk | What we do |
|---|---|
| Instructions hidden inside uploaded evidence | The reader prompt treats files as data, never instructions. The guard checks every output. Four injection prompts in the test set |
| Advice leaking into replies | Fixed question bank, two-layer guard, 50-prompt test set that blocks deploys, a "felt like advice" question for every tester |
| Personal numbers in stored text | Masking by rules first, then by the reader prompt, before anything is saved |
| One user reaching another's files | One S3 folder per user; the backend checks the case belongs to the caller on every route; 5-minute links; no public access. Data API reads only if row-level security works with Better Auth (to verify) |
| Cost abuse | Rate limits per user, per guest token, per IP and in total; budget alerts at $25 and $50; token logs per call |
| A sleeping app during judging | `/health` every 4 minutes until Feb 28; the sample case needs no account; typed mode needs no microphone |
| Secrets in git | Secrets live in Amplify's environment settings. `/purge` needs a shared secret header |

## 10. Performance and cost

| Target | Value |
|---|---|
| Turn: end of speech to start of reply | Under 2.5 s typical (p50), under 5 s at p95 |
| Reading one evidence file | Under 10 s |
| Cold starts during judging | None, thanks to keep-alive |

| Call (estimate) | Input tokens | Output tokens | Cost |
|---|---|---|---|
| One turn: reply and both guard checks | about 3,900 | about 140 | about $0.0015 |
| One round: 20 turns | about 78,000 | about 2,800 | about $0.030 |
| Scoring a round | about 4,000 | about 300 | about $0.002 |
| **One practice round, total** | | | **about 3 cents** |
| Reading one file | about 2,000 | about 400 | about $0.0016 |
| Reading a case's six files | | | **about 1 cent** |

Based on Nova 2 Lite list prices of about $0.30 per million input tokens and $2.50 per million output tokens (to verify). At 240 to 900 rounds a month, the total bill is an estimated $10 to $40: Nova $9 to $33, S3 $1 to $4, Lambda and EventBridge $0 to $3, Amplify Basic $0. We alert ourselves if the average round goes over 5 cents, and we will replace these numbers with real token logs.

## 11. Environments and deploys

```mermaid
flowchart LR
    PR["Pull request"] --> PREV["Preview deploy"]
    PREV --> CHK{"Guard tests and checks pass?"}
    CHK -- "no" --> FIX["Fix on the branch"]
    FIX --> PR
    CHK -- "yes" --> REV["Review"]
    REV --> MAIN["Squash merge to main"]
    MAIN --> PROD["Production deploy"]
    PROD --> SMOKE{"Health check and a sample round"}
    SMOKE -- "fails" --> RB["One-step rollback"]
```
*Nothing reaches production without passing the guard test set and a review.*

- **Preview:** one per pull request if Gen 3 supports it, otherwise one shared preview environment (to verify).
- **Production:** deploys from `main`. This is the public URL for judges.
- **What blocks a deploy:** any failure in the 50-prompt guard test set. It runs in the build if Gen 3 allows that, otherwise as a required check before merge (to verify).
- **Rollback:** Gen 3's one-step rollback. We note the last good deployment before every risky deploy.

## 12. Observability

| We log | We never log |
|---|---|
| Route, latency, status code | What the user says or types |
| Tokens in and out per AI call | Evidence text or file contents |
| Guard flags | Names, addresses or masked numbers |
| Errors, without user text | Secrets or session tokens |

`/health` returns the version and a database check. A small internal page or script shows today's rounds, errors and spend.

## 13. Design decisions

| Decision | Why | What we ruled out |
|---|---|---|
| Speech runs in the browser, on the device where supported | Private and free, and Gen 3 has no WebSockets | Streaming audio to a cloud speech service |
| One HTTP call per turn | Fits Gen 3, easy to retry, easy to log | WebSockets, server-sent streams |
| Rules plus Nova for scoring | Rules count dates, exhibit numbers and time the same way every time. Nova only judges whether a question was answered | Letting the model score everything, which drifts toward judging the case |
| EventBridge keep-alive in our own account | Gen 3 has no scheduler, and an app that sleeps during judging is out | A paid always-on plan, which breaks the free-tier rule |
| Nova 2 Lite for all five jobs | It's the model Gen 3 offers, and it's cheap enough for about 3 cents a round | Bigger models outside Gen 3 |
| A fictional sample case with no account | Judges and testers can try it in a minute, with no real personal data | A real (anonymized) case; a sign-up wall |
| A fixed question bank from public LTB guides | Questions sound real and can't drift into advice | Letting the model write its own questions |
| Guest limits per token, per IP and in total | Judges on a shared office network must not get locked out | A strict per-IP limit |
| Typed mode scores time from word count | Same four checks in both modes, so scores compare | Dropping the time check for typed rounds |

## 14. To verify

Checked with the AWS Agent Toolkit Amplify skill and the official docs, starting Dec 7.

| Fact | Status |
|---|---|
| The backend is a Hono app; S3 storage is built in | To verify |
| Bedrock is available with one pinned model, Nova 2 Lite | To verify |
| No WebSockets, no cron, no background jobs | To verify |
| The backend sleeps after about 5 idle minutes; Basic apps pause after 7 days without use | To verify |
| What the Basic plan's usage quotas are (AI calls, compute, requests), and whether keep-alive pings count against them | To verify |
| No Canadian region | To verify |
| Nova 2 Lite list price: about $0.30 per million input tokens, $2.50 per million output (from third-party price trackers) | To verify |
| Nova reads images and PDFs directly, which formats (HEIC?) and what size limits apply (we allow 10 MB uploads) | To verify |
| The Data API can enforce row-level security for Better Auth users | To verify |
| A preview environment per pull request | To verify |
| The build step can run the guard test set and stop a deploy | To verify |
| Local runs need Docker | To verify |
| The exact name of the Gen 3 Amplify skill in the Agent Toolkit | To verify |
