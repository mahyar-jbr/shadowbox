/**
 * Concept screens for SB-81 and SB-82 (D81), on a branch that never merges: two directions for
 * the landing, a round and the Clarity card, at every width. Built from the real components and the
 * sample case, so the screenshots are honest.
 *   /concepts/a/...  The open binder
 *   /concepts/b/...  The rehearsal room
 */
import { Ellipsis, FileText, Mic, Pause } from "lucide-react";
import { Link, Route, Routes } from "react-router";
import { ButtonLink, IconButton } from "../components/Button";
import { ClarityCard } from "../components/ClarityCard";
import { Doc, ExhibitItem, ExhibitList, Stub } from "../components/casebits";
import { AppBar, Masthead } from "../components/frame";
import { AccountLinks, Brand } from "../components/Layout";
import { Survey } from "../components/Survey";
import { AnswerDock, HearingTable, Marked, PhaseTrack, Transcript, Turn } from "../components/round";
import { mediumDay, shortDay } from "../lib/dates";
import { CASE, EVENTS, EXHIBITS, ROUNDS, SCORE, TURNS } from "./sample";
import "./concepts.css";

const LEAD =
  "A practice Landlord and Tenant Board hearing, built from your own evidence. An AI adjudicator asks the questions, the other side answers back, and you speak, in the same order as the real thing.";
const STEPS = [
  { title: "Pick your hearing", text: "Start with LTB Form T6, a tenant's application about repairs. Small Claims comes next." },
  { title: "Add your evidence", text: "Photos, screenshots of texts, emails and PDFs, up to 10. They're read into a timeline you check and fix." },
  { title: "Rehearse out loud", text: "One question at a time, in the real order. Speak, or type if you'd rather. Pause whenever you need to." },
  { title: "See how clearly you spoke", text: "Your Clarity score checks dates, exhibits, answers and time. Then take your hearing pack into the real thing." },
];
const LINES = [
  { title: "Practice, never advice", text: "The adjudicator never tells you what to argue or how it will go. Ask, and you get free legal help instead." },
  { title: "Clarity, not case strength", text: "Your score is about how clearly you spoke. It never judges your case." },
  { title: "Private by default", text: "Your files are yours alone, and deleted after 30 days or the moment you tap Delete my case." },
];
const noop = () => {};

/** The small objects that illustrate the four steps, drawn from the product itself. */
function StepArt(props: { step: number }) {
  if (props.step === 0) return <Stub date={CASE.hearingDate} />;
  if (props.step === 1)
    return (
      <span className="c-docs">
        <Doc kind="screenshot" />
        <Doc kind="photo" />
        <Doc kind="pdf" />
      </span>
    );
  if (props.step === 2)
    return (
      <span className="c-mic">
        <Mic className="sb-icon" />
      </span>
    );
  return (
    <span className="c-figure">
      78
      <span className="sb-meter">
        {[1, 1, 1, 0.6, 0].map((f, i) => (
          <span key={i} className="sb-meter__cell">
            <span className="sb-meter__fill" style={{ width: `${f * 100}%` }} />
          </span>
        ))}
      </span>
    </span>
  );
}

function RoundBar(props: { title: string }) {
  return (
    <AppBar
      back={{ label: "Leave the round", to: "/concepts" }}
      title={props.title}
      subtitle={CASE.title}
      actions={
        <>
          <IconButton label="Pause the round" icon={<Pause className="sb-icon" />} />
          <IconButton label="More" icon={<Ellipsis className="sb-icon" />} />
        </>
      }
    />
  );
}

function Dock() {
  return (
    <AnswerDock
      state="ready"
      mode="voice"
      answering="Your question for the landlord's representative"
      timeLeftSec={52}
      timeLimitSec={60}
      budget={null}
      canUseMic
      value=""
      onChange={noop}
      onSend={noop}
      onMic={noop}
      onSkip={noop}
      onToggleMode={noop}
    />
  );
}

function ScoreCard() {
  return (
    <section className="c-scorecard" aria-labelledby="c-rounds">
      <h2 id="c-rounds">Your rounds</h2>
      <ol>
        {ROUNDS.map((r) => (
          <li key={r.n} className={r.n === 3 ? "is-now" : undefined}>
            <span>{`Round ${r.n}`}</span>
            <span className="c-scorecard__date">{r.date}</span>
            <span className="c-scorecard__bar" aria-hidden="true">
              <span style={{ width: `${r.clarity}%` }} />
            </span>
            <span className="c-scorecard__n">{r.clarity}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Concept A: the open binder
// ---------------------------------------------------------------------------

function ALanding() {
  return (
    <div className="ca">
      <header className="sb-masthead ca-cover">
        <AppBar brand={<Brand />} actions={<AccountLinks />} />
        <div className="ca-hero">
          <div className="ca-hero__text">
            <h1>Rehearse your hearing out loud.</h1>
            <p className="ca-hero__lead">{LEAD}</p>
            <div className="ca-hero__ctas">
              <ButtonLink size="lg" to="/sample">
                Try the sample case
              </ButtonLink>
              <ButtonLink variant="secondary" size="lg" to="/cases">
                Start my own
              </ButtonLink>
            </div>
            <p className="ca-hero__fine">The sample case is made up and needs no account.</p>
          </div>
          <figure className="ca-specimen" aria-label="What a practice round looks like">
            <div className="ca-specimen__room">
              <HearingTable speaking="user" listening />
            </div>
            <div className="ca-specimen__page sb-transcript">
              <Turn speaker="adjudicator" seconds={41} text="When did you first tell the landlord about the problem, and how?" />
              <Turn speaker="user" seconds={47} text="I texted the property manager on November 3. That text is Exhibit 1." fresh />
            </div>
          </figure>
        </div>
      </header>
      <main className="ca-desk">
        <p className="ca-desk__caption">
          Say a date and it gets highlighted. Name an exhibit and it gets a sticker. They are two of the four things your Clarity score counts.
        </p>
        <section aria-labelledby="ca-how">
          <h2 id="ca-how">How it works</h2>
          <ol className="ca-steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className={`ca-steps__item ca-steps__item--${i + 1}`}>
                <div className="ca-steps__art" aria-hidden="true">
                  <StepArt step={i} />
                </div>
                <h3>
                  <span>{i + 1}</span>
                  {s.title}
                </h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="ca-lines" className="ca-lines">
          <h2 id="ca-lines">The lines we hold</h2>
          <div className="ca-lines__grid">
            {LINES.map((l) => (
              <div key={l.title}>
                <h3>{l.title}</h3>
                <p>{l.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
      <footer className="ca-closing">
        <p>
          Boxers shadowbox before a fight.
          <span>People going to a hearing alone deserve the same.</span>
        </p>
        <ButtonLink size="lg" to="/sample">
          Try the sample case
        </ButtonLink>
      </footer>
    </div>
  );
}

/** The left page of the open binder: the person's own case, to glance at while answering. */
function BinderPage() {
  return (
    <aside className="ca-page ca-page--binder" aria-label="Your case">
      <div className="ca-binder__day">
        <Stub date={CASE.hearingDate} small />
        <div>
          <p className="ca-binder__kind">{CASE.kind}</p>
          <p className="ca-binder__when">Hearing on {mediumDay(CASE.hearingDate)}</p>
        </div>
      </div>
      <h2>Timeline</h2>
      <ol className="ca-events">
        {EVENTS.map((e) => (
          <li key={e.date}>
            <time dateTime={e.date}>{shortDay(e.date)}</time>
            <span>{e.what}</span>
            {e.exhibit && <span className="ca-events__ex">Exhibit {e.exhibit}</span>}
          </li>
        ))}
      </ol>
      <h2>Exhibits</h2>
      <ExhibitList>
        {EXHIBITS.slice(0, 4).map((x) => (
          <ExhibitItem key={x.number} number={x.number} kind={x.kind} title={x.title} meta={shortDay(x.date)} status={{ tone: "done", text: "Read" }} />
        ))}
      </ExhibitList>
    </aside>
  );
}

function ARound() {
  return (
    <div className="ca ca--app">
      <Masthead bar={<RoundBar title="Round 3" />}>
        <div className="ca-roundhead">
          <HearingTable speaking="adjudicator" listening={false} />
          <PhaseTrack phase="respondent_case" />
        </div>
      </Masthead>
      <div className="ca-spread">
        <BinderPage />
        <section className="ca-page ca-page--record" aria-label="The hearing">
          <h1 className="sb-visually-hidden">Round 3</h1>
          <Transcript>
            {TURNS.map((t) => (
              <Turn key={t.seconds} speaker={t.speaker} seconds={t.seconds} text={t.text} />
            ))}
          </Transcript>
          <Dock />
        </section>
      </div>
    </div>
  );
}

function AClarity() {
  return (
    <div className="ca ca--app">
      <Masthead bar={<AppBar back={{ label: "Your case", to: "/concepts" }} title="Round 3" subtitle={CASE.title} />}>
        <h1 className="sb-masthead__title ca-between">Between rounds</h1>
      </Masthead>
      <div className="ca-spread ca-spread--score">
        <section className="ca-page ca-page--score">
          <ClarityCard score={SCORE} round={3} previous={70} firstRound={61} />
        </section>
        <section className="ca-page ca-page--rounds">
          <ScoreCard />
          <div className="ca-actions">
            <ButtonLink size="lg" to="/concepts/a/round">
              Start round 4
            </ButtonLink>
            <ButtonLink variant="secondary" size="lg" to="/concepts/a/round" icon={<FileText className="sb-icon" />}>
              Get the hearing pack
            </ButtonLink>
          </div>
          <Survey metricsId="concept" />
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Concept B: the rehearsal room
// ---------------------------------------------------------------------------

function BLanding() {
  return (
    <div className="cb">
      <div className="cb-room">
        <AppBar brand={<Brand />} actions={<AccountLinks />} className="cb-bar" />
        <section className="cb-hero">
          <h1>Rehearse your hearing out loud.</h1>
          <p>{LEAD}</p>
          <div className="cb-hero__ctas">
            <ButtonLink size="lg" to="/sample">
              Try the sample case
            </ButtonLink>
            <ButtonLink variant="secondary" size="lg" to="/cases">
              Start my own
            </ButtonLink>
          </div>
          <p className="cb-hero__fine">The sample case is made up and needs no account.</p>
        </section>
        <figure className="cb-stage" aria-label="What a practice round looks like">
          <HearingTable speaking="user" listening />
          <figcaption className="cb-caption">
            <span className="cb-caption__who">You</span>
            <span className="cb-caption__line">
              <Marked text="I texted the property manager on November 3. That text is Exhibit 1." fresh />
            </span>
          </figcaption>
        </figure>
      </div>
      <main className="cb-script">
        <section aria-labelledby="cb-how">
          <h2 id="cb-how">How it works</h2>
          <ol className="cb-acts">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <div className="cb-acts__art" aria-hidden="true">
                  <StepArt step={i} />
                </div>
                <p className="cb-acts__n">{i + 1}</p>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="cb-lines" className="cb-lines">
          <h2 id="cb-lines">The lines we hold</h2>
          <div className="cb-lines__grid">
            {LINES.map((l) => (
              <div key={l.title}>
                <h3>{l.title}</h3>
                <p>{l.text}</p>
              </div>
            ))}
          </div>
        </section>
        <footer className="cb-closing">
          <p>
            Boxers shadowbox before a fight.
            <span>People going to a hearing alone deserve the same.</span>
          </p>
          <ButtonLink size="lg" to="/sample">
            Try the sample case
          </ButtonLink>
        </footer>
      </main>
    </div>
  );
}

function BRound() {
  const last = TURNS[TURNS.length - 1]!;
  return (
    <div className="cb cb--app">
      <RoundBar title="Round 3" />
      <h1 className="sb-visually-hidden">Round 3</h1>
      <div className="cb-roundtrack">
        <PhaseTrack phase="respondent_case" />
      </div>
      <div className="cb-theatre">
        <aside className="cb-cues" aria-label="Your timeline">
          <h2>Your timeline</h2>
          <ol>
            {EVENTS.slice(0, 5).map((e) => (
              <li key={e.date}>
                <time dateTime={e.date}>{shortDay(e.date)}</time>
                <span>{e.what}</span>
              </li>
            ))}
          </ol>
        </aside>
        <div className="cb-center">
          <div className="cb-stage cb-stage--round">
            <HearingTable speaking="adjudicator" listening={false} />
          </div>
          <p className="cb-caption cb-caption--now" aria-live="polite">
            <span className="cb-caption__who">Adjudicator</span>
            <span className="cb-caption__line">{last.text}</span>
          </p>
        </div>
        <section className="cb-record" aria-label="Hearing transcript, so far">
          <h2>The record</h2>
          <Transcript>
            {TURNS.slice(0, -1).map((t) => (
              <Turn key={t.seconds} speaker={t.speaker} seconds={t.seconds} text={t.text} />
            ))}
          </Transcript>
        </section>
      </div>
      <div className="cb-dock">
        <Dock />
      </div>
    </div>
  );
}

function BClarity() {
  return (
    <div className="cb cb--app">
      <AppBar back={{ label: "Your case", to: "/concepts" }} title="Round 3" subtitle={CASE.title} />
      <div className="cb-after">
        <h1 className="cb-after__title">Between rounds</h1>
        <div className="cb-lamp">
          <ClarityCard score={SCORE} round={3} previous={70} firstRound={61} />
        </div>
        <div className="cb-after__side">
          <ScoreCard />
          <div className="cb-actions">
            <ButtonLink size="lg" to="/concepts/b/round">
              Start round 4
            </ButtonLink>
            <ButtonLink variant="secondary" size="lg" to="/concepts/b/round" icon={<FileText className="sb-icon" />}>
              Get the hearing pack
            </ButtonLink>
          </div>
          <Survey metricsId="concept" />
        </div>
      </div>
    </div>
  );
}

function Index() {
  return (
    <main className="c-index">
      <h1>Concepts</h1>
      <ul>
        {["a", "b"].map((c) => (
          <li key={c}>
            {c.toUpperCase()}: <Link to={`/concepts/${c}/landing`}>landing</Link> · <Link to={`/concepts/${c}/round`}>round</Link> ·{" "}
            <Link to={`/concepts/${c}/clarity`}>clarity</Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

export function Concepts() {
  return (
    <Routes>
      <Route index element={<Index />} />
      <Route path="a/landing" element={<ALanding />} />
      <Route path="a/round" element={<ARound />} />
      <Route path="a/clarity" element={<AClarity />} />
      <Route path="b/landing" element={<BLanding />} />
      <Route path="b/round" element={<BRound />} />
      <Route path="b/clarity" element={<BClarity />} />
    </Routes>
  );
}
