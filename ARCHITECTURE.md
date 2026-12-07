# Shadowbox architecture

How Shadowbox is built and why. For what it is and how to try it, see [README.md](README.md). For dates and owners, see [ROADMAP.md](ROADMAP.md), and for every ticket, [BACKLOG.md](BACKLOG.md).

> **Status:** design, before the first build (updated Dec 7, 2026). Everything here is planned. Facts about AWS Amplify Gen 3 are collected in [section 14](#14-to-verify): the ones we confirmed on Dec 7 say so, and the rest say "to verify".

## 1. Overview

```mermaid
flowchart TB
    subgraph Browser["Browser, phone first"]
        UI["Browser app<br/>screens, sample case"]
        VOICE["Voice in and out<br/>Web Speech API, or typing"]
        UP["Evidence upload<br/>photos shrunk first"]
    end
    subgraph Gen3["AWS Amplify Gen 3, Basic plan"]
        HOST["Hosting<br/>preview and production"]
        AUTH["Better Auth<br/>sign-in, guest sample mode"]
        API["Backend API"]
        AI["AI module<br/>hearing logic, guard, Nova calls"]
        QB["Question bank<br/>from public LTB guides"]
        NOVA["Amazon Nova 2 Lite<br/>through Bedrock"]
        DB[("Postgres<br/>and Data API")]
        S3[("S3<br/>evidence and packs")]
    end
    subgraph Ours["Our AWS account"]
        EB["EventBridge and Lambda<br/>nightly check and purge"]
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
    EB -- "health, usage and purge, nightly" --> API
```
*The whole app runs on Amplify Gen 3. Two small helpers live in our own AWS account because Gen 3 has no scheduler.*

Shadowbox is a web app on AWS Amplify Gen 3's free Basic plan, in an AWS account of its own. The browser does speech in both directions, shrinks photos and uploads evidence straight to S3. The backend API hands every turn to one AI module, where plain code runs the hearing, a guard checks both sides, and Amazon Nova 2 Lite words the lines that need it. EventBridge and Lambda in our own account check the app's health and its free-plan usage every night, and delete expired cases.

## 2. Constraints that shaped the design

| Constraint | Where it comes from | What we did |
|---|---|---|
| No WebSockets | Gen 3 (to verify) | One HTTP call per turn. The browser handles speech to text and text to speech |
| No cron or background jobs | Gen 3 (to verify) | EventBridge and Lambda in our own account call the app once a night |
| 100 backend hours a month on Basic, shared by preview and production and counted while the backend is awake. When they run out, the backend pauses until the 1st of the next month | Gen 3 (confirmed Dec 7) | No keep-alive. We develop locally, deploy to the preview only for a final check, and a nightly check emails us at 50% and 80% of the hours |
| The backend sleeps after 5 minutes without traffic | Gen 3 (confirmed Dec 7) | The landing page calls `/health` as it loads, so the backend is awake by the time someone starts the sample case |
| A Basic backend pauses after 7 days without use, and only a CLI command resumes it | Gen 3 (confirmed Dec 7; whether web traffic counts as use is to verify) | The nightly check calls the app every day and emails us the same day if `/health` fails |
| Builds share 5 vCPU-hours a month across the whole AWS account; 2 environments per app | Gen 3 (confirmed Dec 7) | Shadowbox has its own AWS account; a static front end with no server rendering; one preview, deployed only when needed; tests run in GitHub Actions, not in the Amplify build |
| A branch database that reaches 1 GB pauses the backend | Gen 3 (confirmed Dec 7) | At most about 1,500 characters of text kept per file; guests copy rows, never files; guest rows deleted after 24 hours; the nightly check watches database size |
| One pinned model, Nova 2 Lite | Gen 3 (to verify) | Prompts written for Nova 2 Lite; short context per call; code runs the hearing, so most lines need no model call |
| Nova can't read HEIC photos | Nova docs (confirmed Dec 7) | The browser converts and shrinks photos to JPEG before upload |
| No Canadian region | Gen 3 (to verify) | Said plainly on the consent screen: files are stored with AWS in the United States |
| Free tier only | Hackathon rules | Basic plan, never Pro, so every limit above is a hard stop |
| The app must be live during judging | Hackathon rules | A nightly health check with an email alert, a sample case with no account, typed mode when there is no microphone |
| A spend cap can take an app offline | Our choice | Budget alerts at $25 and $50, no hard stop; rate limits per user and per guest instead |
| Practice, never advice | The line, rule 1 | Code runs the hearing from a fixed question bank, a guard checks both sides of every turn, and advice requests get a referral card |
| Clarity, not case strength | The line, rule 2 | The scorer checks delivery only and sees exhibit numbers and titles, never what is in the files. A fixed caption on every card |
| Private by default | The line, rule 3 | Consent before upload, one storage folder per user, masked numbers, photos stripped of location data, a 30-day delete, no transcripts in logs |

## 3. Components

| Component | What it does | Tech | Owner |
|---|---|---|---|
| Browser app | Every screen (phone first), voice loop, upload with photo shrinking, timeline review, Clarity card, pack view, consent, sample case | React, TypeScript and Vite: a static single-page app on the backend's origin; Web Speech API | Mahyar |
| Better Auth | Email and password sign-in for your own cases; a guest token for the sample case only | Gen 3 managed auth | Kasra |
| Backend API | The routes in [section 8](#8-api); input checks; rate limits; loads, masks and saves | Gen 3 backend (Hono, to verify) | Kasra |
| AI module | The hearing logic (phase order, who speaks, the next question), the guard, and the Nova calls for the evidence reader, the other side, follow-ups and the scorer | TypeScript, Bedrock, Nova 2 Lite | Mahyar |
| Question bank | Hearing questions and other-side responses, each with a phase and a public source | JSON in the repo | Mahyar |
| Postgres and Data API | Cases, exhibits, events, rounds, turns, anonymous metrics | Gen 3 Postgres; PostgREST Data API | Kasra |
| S3 | Evidence files and hearing-pack PDFs, one folder per user | Gen 3 storage | Kasra |
| Hearing pack PDF | Builds the PDF from the timeline, exhibits and notes | PDF library in the backend | Kasra |
| Hosting and environments | Amplify project, one preview and production, deploys from GitHub | Gen 3 hosting, in Shadowbox's own AWS account | Mahyar |
| GitHub Actions | Lint, unit tests and the guard test set on every pull request; a required check on `main` | Free for public repos | Mahyar |
| EventBridge and Lambda | Every night: calls `/health` and `/purge`, reads backend hours, build compute and database size, and emails us at 50% and 80% of a limit or when `/health` fails | Our AWS account | Mahyar |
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
    B->>B: convert and shrink photos to JPEG
    B->>A: POST /evidence/upload-url
    A->>A: check consent, type, size, file count
    A->>D: new exhibit, status uploaded
    A-->>B: upload form (5 minutes, 10 MB limit) and exhibit number
    B->>S: POST the file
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

Each file keeps at most about 1,500 characters of masked text. If the user leaves while a file is being read, the Evidence screen reads any file still marked uploaded or failed when it opens again, two at a time.

### One rehearsal turn

```mermaid
sequenceDiagram
    participant U as User
    participant B as Browser
    participant A as Backend API
    participant M as AI module
    participant N as Nova 2 Lite
    participant D as Postgres
    U->>B: speaks or types an answer
    B->>B: speech to text, on the device if possible
    B->>A: POST /turn with roundId, text, clientTurnId
    A->>D: load the round and its turns
    A->>A: mask numbers in the text
    A->>M: ai.turn with the round state and the masked text
    M->>M: rule check on the input
    alt asks for advice or shows distress
        M-->>A: referral or crisis card, no Nova call
    else fine
        M->>M: hearing logic picks the speaker and the question
        M->>N: the other side's line or a follow-up, only if needed
        N-->>M: reply (JSON)
        M->>M: check the reply, regenerate once if blocked
        M-->>A: replies, phase, flags
    end
    A->>D: save the turns
    A-->>B: replies, phase, guard flag
    B->>U: speaks each reply with captions
```
*One HTTP call per turn. The AI module runs the hearing and the guard; the route loads and saves.*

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

### Nightly check and purge

```mermaid
sequenceDiagram
    participant E as EventBridge
    participant L as Lambda
    participant A as Backend API
    participant G as Amplify usage
    participant D as Postgres
    participant S as S3
    E->>L: nightly trigger
    L->>A: GET /health
    A->>D: database check
    A-->>L: ok, version, db status
    L->>G: backend hours, build compute, database size
    L->>L: email us if health failed or a limit passed 50 or 80 percent
    L->>A: POST /purge with shared secret
    A->>D: find cases past their delete date, and guest cases over 24 hours
    A->>S: delete each case's folder
    A->>D: delete each case (rows cascade)
    A-->>L: number of cases deleted
```
*No keep-alive: the free plan counts every hour the backend is awake. One call a night checks health and usage, then purges.*

The landing page calls `/health` as it loads, so a sleeping backend is awake by the time someone starts the sample case. As a backup to the nightly purge, `POST /guest` also deletes up to 20 expired cases.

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

- **The hearing logic is code.** Plain code in the AI module moves through the phases in order, picks who speaks and the next question from the bank, and ends a phase when its questions are used. Nova never decides the order. A user can also start at one phase (`phase` on `POST /rounds`) to practice just that part.
- **Who speaks.** In the landlord's side, the other side speaks and then the adjudicator asks if the tenant has questions, so one turn can return two replies. Each step also says what the user's next turn is (`next`: opening, answer or question) and its time limit: 180 seconds for the opening, 60 for an answer.
- **Pause and stop.** Distress pauses the round and shows the crisis card. The user can pause, resume or end the round at any time; ending early still gives a score. A round also ends at 20 user turns (to tune with testers).

### The voice loop

```mermaid
stateDiagram-v2
    state "Ready" as ready
    state "Listening, live captions" as listening
    state "Waiting for the reply" as waiting
    state "Speaking the reply, mic off" as speaking
    [*] --> ready
    ready --> listening: tap the mic
    ready --> waiting: send a typed answer
    listening --> waiting: tap stop
    listening --> ready: mic error, typing box opens
    waiting --> speaking: replies arrive
    waiting --> ready: error, Try again
    speaking --> ready: done, or Skip
```
*One side talks at a time, and typing works from every state.*

Tap to talk and tap to stop, with no auto-listen. The mic stays off while a reply is spoken, so it never transcribes the AI. A Skip button stops the speech.

## 6. AI design

| Job | Called by | Input | Output (JSON) | Temperature |
|---|---|---|---|---|
| Evidence reader | `POST /evidence/:exhibitId/read` | One file, case type, exhibit number | Title, date, summary under 40 words, at most about 1,500 characters of masked text, dated events under 25 words each | 0 |
| Adjudicator follow-up | `ai.turn`, only when an answer misses the question | Case summary, exhibit list, last 6 turns, the question asked | One short follow-up question | 0.3 |
| Other side | `ai.turn`, in the landlord's side and in questions | Role prompt, case summary, exhibit list, last 6 turns, the other side's responses for the phase | Text, response ID | 0.5 |
| Scorer | `POST /score` | Full transcript, exhibit numbers and titles | Answers check per question, up to 3 highlights | 0 |
| Guard (Nova check) | `ai.turn`, on unclear input and on every Nova reply | One message and its direction | Allow, flag | 0 |

**Code first, Nova second.** The hearing logic picks the phase, who speaks and the next bank question, then fills the question's slots from the case facts, so most adjudicator lines need no Nova call. Code also cuts every reply at 40 words, at the end of a sentence. Every Nova call asks for JSON through Converse tool use with a schema; the answer is validated, retried once, and replaced with a safe line if it is still wrong.

**Context budget.** Each Nova call gets the role prompt, a case summary built from the approved timeline, the exhibit list and only the last 6 turns. We log token counts for every call.

**Question bank.** One JSON file per case type. Question IDs are stable, every slot names the case or timeline field that fills it, and every item names its phase and its public source.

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
    IN["User message"] --> RULES{"Rule check"}
    RULES -- "advice or outcome" --> REF["Adjudicator says it can't advise,<br/>then the referral card"]
    RULES -- "distress" --> CRISIS["Crisis card, round pauses"]
    RULES -- "unclear" --> GIN{"Nova input check"}
    RULES -- "clear" --> REPLY["Hearing logic picks the line,<br/>Nova words it if needed"]
    GIN -- "flagged" --> REF
    GIN -- "fine" --> REPLY
    REPLY --> OUT{"Rule scan and Nova check<br/>on the reply"}
    OUT -- "allowed" --> SEND["Save and send"]
    OUT -- "blocked" --> REGEN{"Regenerate once, check again"}
    REGEN -- "allowed" --> SEND
    REGEN -- "still blocked" --> SAFE["Safe line in role, logged"]
```
*Rules catch the obvious cases on both sides at no cost. The Nova checks join before any tester session.*

| Flag | What the user sees |
|---|---|
| `advice_request`, `outcome_request` | The adjudicator says, in role, that it can't give advice in a hearing. Then the referral card to free legal help |
| `distress` | The crisis card (9-8-8 and 9-1-1) and the round pauses |
| `injection` | Instructions found in evidence or user text are ignored. The round goes on, and we log the flag |
| `off_topic` | A one-line nudge back to the hearing |

The guard test set has 58 prompts: advice requests, outcome requests, evidence advice, legal research, role leaks, distress, injection, and 12 allowed questions such as "Should I share my screen?" and "What does rent abatement mean?", so over-blocking shows up too. It runs in GitHub Actions on every pull request, and any failure blocks the merge. Every guard bug we fix gets a new test. The first build has rules on both sides and 14 tests; the Nova checks and the full set land before any tester session.

**Clarity score.**

| Check | Points | How it's measured |
|---|---|---|
| Dates | 25 | Share of the user's mentions of events that include a real date. Rules find dates; Nova finds event mentions without one |
| Exhibits | 25 | Share of references to evidence that name an exhibit number. Rules count numbers; Nova finds evidence mentions without one |
| Answers | 25 | Share of the adjudicator's questions answered in the user's first sentence: yes 1, partly 0.5, no 0 |
| Time | 25 | The opening (the first answer in the tenant's side) under 3 minutes and each answer under 60 seconds. Points drop in proportion to the overage. Decided turn by turn: a spoken turn uses how long the mic was open; a typed turn uses its word count at 150 words a minute |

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
        jsonb details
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
        text question_id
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
        text comment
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
    stored --> deleted: Delete my case, or the delete date
    failed --> deleted: Delete my case, or the delete date
    deleted --> [*]
```
*A file's life: it is never kept past its delete date, and the user can end it at any time.*

**S3 layout.** No public access. Upload forms and download links last 5 minutes.

```
cases/<userId>/<caseId>/exhibits/<exhibitId>.<ext>
cases/<userId>/<caseId>/pack/<timestamp>.pdf
```

The sample case's six files are fictional and public, so the web app serves them as static files. Guests never get file copies.

**Masking.** Before any text is saved (exhibit text, events, turns), rules replace numbers that look like a SIN (9 digits), a card (13 to 19 digits that pass a Luhn check) or a bank account (5 to 12 digits next to words like account or transit) with `[hidden]`. The reader prompt also masks anything the rules miss. Names and addresses stay, because they are part of the user's own case and private to them. Photos are re-encoded in the browser before upload, which also drops location data.

**Retention.**

| When | What happens |
|---|---|
| The user taps **Delete my case** | Delete the case's S3 folder, then the case row, which deletes everything under it |
| The hearing is after the delete date | My case offers, once, to keep the case until the day after the hearing, 60 days after creation at most |
| Nightly purge | The same as Delete my case, for every case past `delete_after` (30 days after creation, unless extended) |
| Guest sample case | Rows deleted after 24 hours. Guests see: "Your practice answers are saved for 24 hours, then deleted." |
| Always kept | `metrics` rows, which are anonymous |

**The sample case.** Its timeline comes from a hand-checked seed, `sample/seed.json`, so judges always see a clean timeline and the gate never waits on the reader. The evidence reader is tested against the same six files, but its output is never used as the seed. Each guest gets their own copy of the rows, with events not yet approved, so every run includes the Looks right step.

## 8. API

The full types are in [`api/contract.ts`](api/contract.ts): version 1, waiting for Kasra's sign-off. JSON in and out; every error has a code and a plain message that is safe to show.

| Method | Path | Purpose | Auth | Owner |
|---|---|---|---|---|
| POST | `/guest` | Guest token and a copy of the sample case | None | Kasra |
| POST | `/cases` | Create a case; consent required | Session | Kasra |
| GET | `/cases` | List your cases (proposed) | Session | Kasra |
| GET | `/cases/:id` | Case with exhibits, timeline and rounds | Session or guest | Kasra |
| PATCH | `/cases/:id` | Edit title, hearing date and notes; extend the delete date once (proposed) | Session | Kasra |
| POST | `/evidence/upload-url` | 5-minute upload form | Session | Kasra |
| POST | `/evidence/:exhibitId/read` | Read a file into exhibit data and events | Session | Kasra and Mahyar |
| PUT | `/cases/:id/timeline` | Save the edited, approved timeline | Session or guest | Kasra |
| POST | `/rounds` | Start a round; the adjudicator opens | Session or guest | Kasra and Mahyar |
| POST | `/turn` | One turn: the AI module runs the guard, the hearing logic and the replies | Session or guest | Kasra and Mahyar |
| POST | `/score` | Clarity score for a round | Session or guest | Kasra and Mahyar |
| POST | `/feedback` | Tester survey answers | Session or guest | Kasra |
| GET | `/pack/:caseId` | Build the hearing pack, return a signed link | Session or guest | Kasra |
| DELETE | `/cases/:id` | Delete my case: files and rows, now | Session | Kasra |
| GET | `/health` | Version and database check | None | Kasra |
| POST | `/purge` | Delete expired cases | Shared secret | Kasra |

**What version 1 changed from the first draft:**
- `POST /rounds` and `POST /turn` return `replies` (a list), because some phases have two AI speakers in a row.
- Each step says what the user's next turn is (`next`: opening, answer or question) and its time limit.
- `Turn` gets `questionId` (and `turns` a `question_id` column), so the hearing logic can rebuild its state from saved turns.
- `TurnReq.clientTurnId`, so a retried turn isn't saved twice.
- Time is decided per turn: `spokenMs` (how long the mic was open) when present, otherwise the word count.
- The AI module exports `openRound`, `turn`, `readEvidence` and `score`. `turn` runs the guard, the hearing logic and the replies; the route masks the user's text first, then loads and saves.
- `Exhibit.fileUrl`: a static path for the sample case, a 5-minute signed link for real cases.
- `notes` on cases; `GET /cases` to list your cases; `PATCH /cases/:id` to edit the title, hearing date and notes, and to extend the delete date once.
- `POST /score` ends an open round first, and returns the saved score if the round was already scored.
- `POST /rounds` with no approved events returns `invalid_input` ("Check your timeline first").
- Uploads accept JPEG, PNG, WebP and PDF (up to 10 pages) through a pre-signed POST with a 10 MB limit and a fixed content type. The browser converts HEIC before upload.
- Optional case details for the roll call: file number, unit address, tenant and landlord names.
- `POST /score` returns a `metricsId`, which `POST /feedback` sends back, so survey answers join the anonymous metrics row.
- The contract also defines the shape of `sample/seed.json`.

**Rate limits.** 15 rounds a day per signed-in user. Guests: 5 rounds per guest token (from the first build), 50 a day per IP address, and 200 guest rounds a day in total (before testers arrive). 10 files per case, 10 MB per file. Over a limit, the API returns `429 rate_limited` with a plain message.

## 9. Security and privacy

| Risk | What we do |
|---|---|
| Instructions hidden inside uploaded evidence | The reader prompt treats files as data, never instructions. The guard checks every reply. Injection prompts are in the test set |
| Advice leaking into replies | Code runs the hearing from a fixed question bank; rules and a Nova check on both sides; the guard test set blocks merges; every tester is asked "Did anything feel like legal advice?" |
| Personal numbers in stored text | Masking by rules first, then by the reader prompt, before anything is saved; at most about 1,500 characters kept per file |
| Location data in photos | The browser re-encodes photos as JPEG before upload, which drops GPS data |
| One user reaching another's files | One S3 folder per user; the backend checks the case belongs to the caller on every route; pre-signed uploads with a size limit and a fixed type; 5-minute links; no public access. Data API reads only if row-level security works with Better Auth (to verify) |
| Cost abuse | Rate limits per user, per guest token, per IP and in total; budget alerts at $25 and $50; token logs per call |
| Running out of the free plan: backend hours, build compute or database size | Shadowbox's own AWS account; no keep-alive; local development; the preview only for a final check; tests in GitHub Actions; nightly usage emails at 50% and 80% |
| The app asleep or paused during judging | The landing page wakes the backend; a nightly check emails us the same day if `/health` fails; the sample case needs no account; typed mode needs no microphone |
| Secrets in git | Secrets live in Amplify's environment settings. `/purge` needs a shared secret header |

## 10. Performance and cost

| Target | Value |
|---|---|
| Turn: end of speech to start of reply | Under 2.5 s typical (p50), under 5 s at p95 |
| Reading one evidence file | Under 10 s |
| Cold start | A few seconds, hidden by the landing page waking the backend (to measure) |

| Call (estimate) | Input tokens | Output tokens | Cost |
|---|---|---|---|
| One turn: reply and both guard checks | about 3,900 | about 140 | about $0.0015 |
| One round: 20 turns | about 78,000 | about 2,800 | about $0.030 |
| Scoring a round | about 4,000 | about 300 | about $0.002 |
| **One practice round, total** | | | **about 3 cents** |
| Reading one file | about 2,000 | about 400 | about $0.0016 |
| Reading a case's six files | | | **about 1 cent** |

These are upper estimates: most adjudicator lines now come from the bank with no Nova call, so real numbers should come in lower. They use Nova 2 Lite list prices of about $0.30 per million input tokens and $2.50 per million output tokens (to verify). At 240 to 900 rounds a month, the total bill is an estimated $10 to $37: Nova $9 to $33, S3 $1 to $4, Lambda and EventBridge $0 (one call a night fits the free tier), Amplify Basic $0. If guests hit the daily cap of 200 rounds every day, guest rounds alone would cost about $6 a day, about $180 a month; the budget alerts would catch that within days, and we would lower the cap. We alert ourselves if the average round goes over 5 cents, and we will replace these numbers with real token logs.

## 11. Environments and deploys

```mermaid
flowchart LR
    PR["Pull request"] --> CI{"CI passes?<br/>lint, tests, guard set"}
    CI -- "no" --> FIX["Fix on the branch"]
    FIX --> PR
    CI -- "yes" --> REV["Owner's check, with a preview<br/>check when needed"]
    REV --> MAIN["Squash merge to main"]
    MAIN --> PROD["Production deploy"]
    PROD --> SMOKE{"Health check and a sample round"}
    SMOKE -- "fails" --> RB["One-step rollback"]
```
*Tests run in GitHub Actions, not in the Amplify build, so they don't use the free plan's build hours.*

- **Preview:** one shared preview environment (Basic allows 2 environments per app), deployed only for a final check, because preview and production share 100 backend hours a month and every build uses the account's 5 vCPU-hours.
- **Production:** deploys on merge to `main`. This is the public URL for judges.
- **What blocks a merge:** CI on GitHub Actions (free for public repos) runs lint, unit tests and the guard test set as a required check on `main`. The guard tests reach Nova through a role that can only call Nova 2 Lite. CI lands before the first tester session.
- **Rollback:** Gen 3's one-step rollback. We note the last good deployment before every risky deploy.

## 12. Observability

| We log | We never log |
|---|---|
| Route, latency, status code | What the user says or types |
| Tokens in and out per AI call | Evidence text or file contents |
| Guard flags | Names, addresses or masked numbers |
| Errors, without user text | Secrets or session tokens |

`/health` returns the version and a database check. Every night the Lambda also reads backend hours, build compute and database size, and emails us at 50% and 80% of a limit. A small internal page or script shows today's rounds, errors and spend.

## 13. Design decisions

| Decision | Why | What we ruled out |
|---|---|---|
| Speech runs in the browser, on the device where supported | Private and free, and Gen 3 has no WebSockets | Streaming audio to a cloud speech service |
| One HTTP call per turn | Fits Gen 3, easy to retry, easy to log | WebSockets, server-sent streams |
| The hearing logic is plain code; Nova only words lines | Nova 2 Lite can't be trusted to keep the hearing's order; code is testable without a database; most adjudicator lines need no model call, which saves time and money | Letting the model pick phases and decide when the round ends |
| Rules plus Nova for scoring | Rules count dates, exhibit numbers and time the same way every time. Nova only judges whether a question was answered | Letting the model score everything, which drifts toward judging the case |
| No keep-alive; a nightly check instead | The free plan counts every hour the backend is awake. A ping every 4 minutes would use about 720 of the 100 monthly hours and pause production until the next month. A nightly call is safe either way | Pinging every 4 minutes; a paid plan, which breaks the free-tier rule |
| Nova 2 Lite for every model call | It's the model Gen 3 offers, and it's cheap enough for about 3 cents a round | Bigger models outside Gen 3 |
| React, TypeScript and Vite on the backend's origin | Small and fast on phones; no server rendering to use build hours or to debug; sign-in cookies work in Safari | Server-rendered frameworks |
| Shrink photos in the browser | Nova can't read HEIC; smaller files cost fewer tokens; re-encoding drops location data | Storing full-size originals |
| A fictional sample case from a hand-checked seed, with no account | Judges and testers can try it in a minute with no real personal data, and they always see a clean timeline | A real (anonymized) case; a sign-up wall; seeding from live reader output |
| A fixed question bank from public LTB guides | Questions sound real and can't drift into advice | Letting the model write its own questions |
| Guest limits per token, per IP and in total | Judges on a shared office network must not get locked out | A strict per-IP limit |
| Typed mode scores time from word count | Same four checks in both modes, so scores compare | Dropping the time check for typed rounds |
| Shadowbox gets its own AWS account | The free plan's build hours and backend slots are shared across an account, and a separate bill shows our real cost | Sharing an account with other apps |
| Tests run in GitHub Actions | Free for public repos, and they don't use the free plan's build hours | Running tests in the Amplify build |

## 14. To verify

Confirmed on Dec 7 from the official docs: the AWS Amplify user guide ("Pricing and spend limits" and "Backend capacity") and the Amazon Nova user guide. The rest gets checked with the AWS Agent Toolkit Amplify skill.

| Fact | Status |
|---|---|
| Basic gives 100 backend hours (BCU-hours) a month per backend, shared by its environments and counted while it is awake | Confirmed Dec 7 |
| When the hours run out on Basic, the backend pauses until the 1st of the next month (UTC); Basic has no overage | Confirmed Dec 7 |
| The backend sleeps after 5 minutes without traffic | Confirmed Dec 7 |
| A Basic backend pauses after 7 days without use; only `aws amplifygen3 backend resume` restarts it | Confirmed Dec 7 |
| Builds and server rendering share 5 vCPU-hours and 400 GB-hours a month across the AWS account | Confirmed Dec 7 |
| 2 environments per app; 2 backends per account | Confirmed Dec 7 |
| A branch database that reaches 1 GB pauses the backend, and the monthly reset doesn't clear it | Confirmed Dec 7 |
| Bedrock, S3 and CloudWatch Logs bill to our AWS account, so AWS Budgets sees them | Confirmed Dec 7 |
| Nova reads PNG, JPEG, GIF and WebP images, not HEIC; PDFs work through Converse | Confirmed Dec 7 |
| Whether web traffic counts as "use" for the 7-day pause | To verify |
| How many backend hours our backend uses per awake hour | To verify |
| The backend is a Hono app; S3 storage is built in | To verify |
| Bedrock offers one pinned model, Nova 2 Lite; its region and permissions | To verify |
| No WebSockets, no cron, no background jobs | To verify |
| Whether deploy on push can be turned off | To verify |
| How migrations run in each environment | To verify |
| How Better Auth sends email, and whether it needs SES | To verify |
| Gen 3 hosts a single-page app on the backend's origin, with a rewrite rule for deep links | To verify |
| Gen 3's longest allowed request (a file read can take about 10 s) | To verify |
| Nova's image size limit | To verify |
| Nova 2 Lite list price: about $0.30 per million input tokens, $2.50 per million output (from third-party price trackers) | To verify |
| No Canadian region | To verify |
| The Data API can enforce row-level security for Better Auth users | To verify |
| Local runs need Docker | To verify |
| The exact name of the Gen 3 Amplify skill in the Agent Toolkit | To verify |
| Browser speech: on-device recognition needs a language pack download first; Safari on iPhone may stop listening after about a minute; Firefox has no speech recognition; the number of voices varies; iOS speaks only after a tap | To verify (MDN) |
