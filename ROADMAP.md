# Shadowbox roadmap

What happens when, who owns it, and whether we're on track. For what Shadowbox is, see [README.md](README.md). For how it's built, see [ARCHITECTURE.md](ARCHITECTURE.md).

> **Status (Dec 7, 2026):** Phase 1, setup and skeleton. Next gate: Dec 14, a typed practice round works end to end on the live URL. **On track.**

Everything we build holds to three rules: practice, never advice; clarity, not case strength; private by default. A milestone that breaks one of them isn't done.

## Key dates

| Date | What |
|---|---|
| Dec 7, 2026, 12:00 AM PST (3:00 AM Toronto) | Hackathon launch; the official Rules post. Our first commit lands after this |
| **Dec 14** | Gate 1: a typed round works end to end on the live URL |
| **Dec 21** | Gate 2: 10 or more practice rounds by real testers |
| Dec 24 to Jan 1 | Holidays: a slower week |
| **Jan 10** | Gate 3: feature freeze; 30 tester rounds with before and after numbers |
| **Jan 14** | We submit |
| Jan 15, 11:59 PM PST (2:59 AM Jan 16, Toronto) | Official deadline |
| Week of Jan 18 | Judging gate 1: AI scoring picks the top 100 |
| Week of Jan 25 | Judging gate 2: AWS experts pick 50 finalists |
| Week of Feb 1 | Finalists get judge feedback and one week to revise |
| Week of Feb 8 | Judging gate 3: 10 winners, 2 per category |
| Week of Feb 22 | Winners announced |
| Until Feb 28 | The app stays live, with keep-alive on |

## The plan at a glance

```mermaid
gantt
    title Shadowbox, Dec 7 to Jan 15
    dateFormat YYYY-MM-DD
    axisFormat %b %d
    section Gates
    Launch                         :milestone, m0, 2026-12-07, 0d
    Gate 1 typed round live        :milestone, m1, 2026-12-14, 0d
    Gate 2 ten real rounds         :milestone, m2, 2026-12-21, 0d
    Holidays                       :crit, hol, 2026-12-24, 2027-01-02
    Gate 3 feature freeze          :milestone, m3, 2027-01-10, 0d
    We submit                      :milestone, m4, 2027-01-14, 0d
    section Front end
    Screens, consent, sample case  :fe1, 2026-12-07, 2026-12-14
    Rehearsal screens and voice    :fe2, 2026-12-11, 2026-12-21
    Clarity card and pack view     :fe3, 2026-12-14, 2026-12-21
    Accessibility and polish       :fe4, 2026-12-22, 2027-01-04
    section AI and hosting
    Amplify app live and deploys   :ai1, 2026-12-07, 2026-12-10
    Evidence reader, typed round   :ai2, 2026-12-09, 2026-12-14
    Clarity scorer and guard tests :ai3, 2026-12-14, 2026-12-21
    Keep-alive and budget alerts   :ai4, 2026-12-14, 2026-12-18
    Small Claims question bank     :ai5, 2026-12-22, 2027-01-04
    section Backend and data
    Sign-in, upload, tables, stubs :be1, 2026-12-07, 2026-12-12
    Turns, scores, pack, deletion  :be2, 2026-12-12, 2026-12-20
    Reliability and tester fixes   :be3, 2026-12-22, 2027-01-04
    section Testers
    Wave 1                         :t1, 2026-12-16, 2026-12-22
    Wave 2                         :t2, 2027-01-04, 2027-01-11
    section Submission
    Demo video                     :s1, 2027-01-08, 2027-01-14
    README and article             :s2, 2027-01-08, 2027-01-14
```
*Most of the build happens before the holidays. Small Claims and polish fill the slow week, and both can be cut.*

## Phases and gates

| Phase | Dates | Goal | What we show at the gate | Exit criteria |
|---|---|---|---|---|
| 0. Understand and plan | Dec 6 to 7 | README, ARCHITECTURE and ROADMAP agreed | These three documents | Approved by Mahyar |
| 1. Setup and skeleton | Dec 7 to 13 | Repo, Amplify app live, sign-in, upload, evidence reader, typed rehearsal | A typed round of the sample case on the live URL, from timeline to reply | Gate 1 on Dec 14 |
| 2. Voice, score, pack | Dec 14 to 20 | Voice loop, Clarity score, hearing pack, guard tests, privacy features, keep-alive | 10 or more rounds by real testers, with scores | Gate 2 on Dec 21 |
| 3. Small Claims and polish | Dec 22 to Jan 3 | Small Claims practice, accessibility, reliability, fixes from testers | A Small Claims round, or a decision to cut it | Small Claims works, or is cut |
| 4. Testers, wave 2 | Jan 4 to 10 | 30 rounds in total, numbers collected | Round 1 vs round 3 Clarity, preparedness, "felt like advice" | Gate 3 on Jan 10 (freeze) |
| 5. Submission | Jan 8 to 14 | Video, article, final README, Agent Toolkit proof, category tag | The submitted project | Submitted Jan 14 |
| 6. Judging | Jan 15 to Feb 28 | Stay live; revise if we're finalists | A working app at the public URL | Live the whole time |

## Who owns what

| Workstream | Owner |
|---|---|
| Screens, design, voice loop, consent, sample case | Mahyar |
| Nova prompts, question bank, guard and its tests, Clarity scorer | Mahyar |
| Amplify project, environments, deploys, keep-alive, budget alerts, Agent Toolkit proof | Mahyar |
| API routes, Better Auth, S3 uploads, Postgres, masking, deletion, purge, hearing pack PDF | Kasra |
| README and article drafts, tester sign-ups and scheduling, before and after numbers | Kasra |
| Demo video | Mahyar |
| Plan, reviews, merges, schedule, decisions | Mahyar |
| Tester sessions, guard review, submission | Both |

## Milestone checklists

These are the big deliverables. Day-to-day tickets are in [BACKLOG.md](BACKLOG.md).

**Phase 0: plan (Dec 6 to 7)**
- [x] README, ARCHITECTURE and ROADMAP agreed

**Phase 1: setup and skeleton (Dec 7 to 13)**
- [ ] Public repo with these three documents as the first commit
- [ ] Amplify skill installed in the AWS Agent Toolkit, proof saved in `docs/proof/`
- [ ] Hackathon Rules read: who can enter, how teams work
- [ ] Every "to verify" fact in ARCHITECTURE checked
- [ ] API contract signed off (`api/contract.ts`), with stubs the front end can build against
- [ ] Amplify Gen 3 app live, `/health` answering
- [ ] Sign-in, guest token and the sample case
- [ ] Upload to S3 and the Postgres tables
- [ ] Evidence reader working on the six sample files
- [ ] **Gate 1:** a typed round end to end on the live URL

**Phase 2: voice, score, pack (Dec 14 to 20)**
- [ ] Voice loop with captions, two voices and typed fallback
- [ ] Clarity score card with the caption, and round history
- [ ] Hearing pack PDF
- [ ] Guard and its 50-prompt test set, blocking deploys
- [ ] Consent screen, masking, Delete my case, nightly purge
- [ ] Keep-alive every 4 minutes and budget alerts at $25 and $50
- [ ] **Gate 2:** 10 or more real tester rounds

**Phase 3: Small Claims and polish (Dec 22 to Jan 3)**
- [ ] Small Claims question bank and round, or a recorded decision to cut it
- [ ] Accessibility pass: keyboard, labels, contrast, captions
- [ ] Fixes from wave 1 testers
- [ ] Real token counts replace the cost estimates

**Phase 4: testers, wave 2 (Jan 4 to 10)**
- [ ] 30 tester rounds in total
- [ ] Results and screenshots in the README
- [ ] **Gate 3:** feature freeze on Jan 10

**Phase 5: submission (Jan 8 to 14)**
- [ ] Demo video under 3 minutes
- [ ] Article of 500+ words in the six required parts, with what it costs to run
- [ ] README final: live URL, video, article, architecture diagram
- [ ] Builder Center project with one tag, `#daily-life-enhancement`, and both team members listed
- [ ] Guard test set passes on production; keep-alive and budget alerts on
- [ ] **Submitted on Jan 14**

**Phase 6: judging (Jan 15 to Feb 28)**
- [ ] Live the whole time
- [ ] If we're finalists: judge feedback handled in the revision week

## Testers

- **Where we find them:** law school advocacy clubs, student housing offices, tenant groups, and people we know who have a dispute.
- **The session:** 20 minutes, 3 rounds, on the sample case or their own case.
- **What we measure:** Clarity in round 1 vs round 3; "Do you feel more prepared?" (1 to 5); "Did anything feel like legal advice?" (yes or no). Stored anonymously, with no user or case ID.
- **Waves:** wave 1 from Dec 16 to 21 (10 or more rounds); wave 2 from Jan 4 to 10 (30 rounds in total).
- **Who:** Kasra schedules; both of us run sessions.

## Risks

| Risk | Likely | Impact | What we do | Owner |
|---|---|---|---|---|
| Gen 3 works differently from our research | Medium | High | Check every "to verify" fact on Dec 7 with the Amplify skill and docs; update ARCHITECTURE the same day | Mahyar |
| Basic plan quotas pause the app or cap AI calls | Medium | High | Find the quotas on Dec 7; measure what keep-alive and a round use; adjust the ping rate and limits to fit | Mahyar |
| Canada can't enter, or the team rules change | Low | High | Read the Rules on Dec 7, before any build work | Mahyar |
| Not enough testers | Medium | High | Outreach starts in week 1; the sample case works for testers with no case; a harder push in wave 2 | Kasra |
| The guard lets advice through | Medium | High | 50-prompt test set blocks deploys; a new test for every failure; we ask every tester | Mahyar |
| The app sleeps or pauses during judging | Low | High | Keep-alive every 4 minutes until Feb 28; we check the live URL daily during judging | Mahyar |
| Costs spike | Low | Medium | Budget alerts at $25 and $50; limits per user, per guest and in total; token logs | Mahyar |
| The holiday slowdown | High | Medium | No gate during the holidays; Small Claims and polish are the parts we can cut | Both |
| Voice support varies by browser | High | Low | Typed mode always works; captions on every line; test Chrome and Safari on phones | Mahyar |
| Backend routes land late | Medium | Medium | Contract first; the front end builds against stubs until the routes land | Kasra |
| Kasra not yet on the Builder Center team | Medium | Medium | Retry after launch; must be done well before Jan 14 | Mahyar |

## If a gate slips

| Gate | What we cut |
|---|---|
| Dec 14: typed round not live | Drop Small Claims; ship LTB T6 only |
| Dec 21: fewer than 10 real rounds | Testers use the sample case only; push outreach harder in wave 2 |
| Jan 10: features not done | Freeze anyway. Polish beats features |

We flag a slip the day it happens, with the cut that goes with it.

## How we stay on track

- **One backlog.** [BACKLOG.md](BACKLOG.md) lists every ticket with an ID, one owner, a size, a clear "done when" and its state. Each person works on one ticket at a time.
- **Review before every merge.** Every change is a small pull request for one ticket that says how it was tested. It is reviewed against the three rules and the API contract, then squash-merged into `main`.
- **Gate check-ins** on Dec 14, Dec 21 and Jan 10. If a gate is missed, we pick the cut on the same day.
- **Living documents.** When a fact changes (a Gen 3 detail is confirmed, real numbers arrive, screenshots are ready), we update these three files.

**A ticket is done when:**
- Its "done when" is met and shown working (on preview, or locally if it can't be deployed yet).
- The pull request says how it was tested.
- Anything touching prompts, scoring or copy still holds the three rules, and the guard test set passes.
- It is reviewed, merged into `main`, and the board is updated.

## After we submit

| When | What happens | What we do |
|---|---|---|
| Jan 15 to 17 | The deadline passes | Change only what keeps the app running, unless the Rules allow more. Check the live URL, keep-alive and spend daily |
| Week of Jan 18 | AI scoring picks the top 100 | Stay live; watch errors and guest limits |
| Week of Jan 25 | AWS experts pick 50 finalists | Stay live; check the sample case works signed out, every day |
| Week of Feb 1 | Finalists get feedback and a week to revise | If we're finalists: sort the feedback, ship fixes in small pull requests, rerun the guard tests, update the README |
| Week of Feb 8 | Judges pick 10 winners | Stay live |
| Week of Feb 22 | Winners announced | Stay live |
| Feb 28 | Judging ends | Turn off keep-alive; purge remaining cases; decide what's next |
