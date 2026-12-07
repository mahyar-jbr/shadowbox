import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Link, useParams } from "react-router";
import type { NextTurnInfo, Phase, Referral, RoundStepRes, ScoreRes, Turn } from "../../../api/contract";
import { GUEST_NOTE } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api, loadGuest } from "../api/client";
import { useCase } from "../api/useCase";
import { ClarityCard } from "../components/ClarityCard";
import { Survey } from "../components/Survey";
import { formatDay } from "../lib/dates";
import { answerLabel, budgetLine, phaseLine, speakerName, wordBudget, wordCount } from "../lib/hearing";

type Item = { key: string; turn: Turn } | { key: string; referral: Referral };
type Status = "intro" | "starting" | "active" | "sending" | "paused" | "ended" | "done";
type Problem = { message: string; canRetry: boolean };

const errorMessage = (e: unknown) => (e instanceof ApiRequestError ? e.message : MESSAGES.server);

export function Rehearsal() {
  const { id: caseId = "" } = useParams();
  const isGuest = loadGuest()?.sampleCaseId === caseId;

  const [status, setStatus] = useState<Status>("intro");
  const [roundId, setRoundId] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [phase, setPhase] = useState<Phase>("roll_call");
  const [next, setNext] = useState<NextTurnInfo | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<{ clientTurnId: string; text: string } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [startProblem, setStartProblem] = useState<{ message: string; timelineFirst: boolean } | null>(null);
  const [emptyError, setEmptyError] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { state: caseState, reload: reloadCase } = useCase(caseId);
  const [score, setScore] = useState<
    { status: "idle" | "loading" | "none" } | { status: "ready"; data: ScoreRes } | { status: "error"; message: string }
  >({ status: "idle" });

  /** Scores a finished round. A round with no answers has nothing to score. */
  async function scoreRound(id: string | null, answered: boolean) {
    if (!id || !answered) {
      setScore({ status: "none" });
      return;
    }
    setScore({ status: "loading" });
    try {
      const data = await api("POST /score", { body: { roundId: id } });
      setScore({ status: "ready", data });
      reloadCase(); // for round 1 vs this round
    } catch (e) {
      setScore({ status: "error", message: errorMessage(e) });
    }
  }
  const drawerButtonRef = useRef<HTMLButtonElement>(null);
  const drawerTitleRef = useRef<HTMLHeadingElement>(null);

  // While the drawer is open: focus starts inside it, and Escape closes it from anywhere.
  useEffect(() => {
    if (!drawerOpen) return;
    drawerTitleRef.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        drawerButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const answerRef = useRef<HTMLTextAreaElement>(null);
  const crisisRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const [focusTarget, setFocusTarget] = useState<"answer" | "crisis" | "end" | null>(null);

  // Keep the newest message in view, above the docked answer box.
  useEffect(() => {
    logRef.current?.lastElementChild?.scrollIntoView?.({ block: "nearest" });
  }, [items.length, status]);

  useEffect(() => {
    if (!focusTarget) return;
    const el = { answer: answerRef, crisis: crisisRef, end: endRef }[focusTarget].current;
    el?.focus({ preventScroll: focusTarget === "answer" });
    setFocusTarget(null);
  }, [focusTarget, status]);

  function addStep(step: RoundStepRes, userTurn?: Item) {
    const added: Item[] = [];
    if (userTurn) added.push(userTurn);
    for (const reply of step.replies) added.push({ key: `t${reply.seq}`, turn: reply });
    if (step.referral) added.push({ key: crypto.randomUUID(), referral: step.referral });
    setItems((prev) => [...prev, ...added]);
    setPhase(step.phase);
    setNext(step.next);
    if (step.referral?.kind === "crisis") {
      setStatus("paused");
      setFocusTarget("crisis");
    } else if (step.roundDone || !step.next) {
      setStatus("done");
      setFocusTarget("end");
      void scoreRound(step.roundId, true);
    } else {
      setStatus("active");
      setFocusTarget("answer");
    }
  }

  async function start() {
    setStatus("starting");
    setStartProblem(null);
    try {
      const step = await api("POST /rounds", { body: { caseId, mode: "typed" } });
      setRoundId(step.roundId);
      setItems([]);
      addStep(step);
    } catch (e) {
      const message = errorMessage(e);
      setStartProblem({ message, timelineFirst: e instanceof ApiRequestError && e.code === "invalid_input" });
      setStatus("intro");
    }
  }

  async function send() {
    const text = draft.trim();
    if (!text) {
      setEmptyError(true);
      answerRef.current?.focus();
      return;
    }
    if (!roundId) return;
    setEmptyError(false);
    setProblem(null);
    // Same text after a failure: reuse the id, so the server never saves the turn twice.
    const clientTurnId = pending?.text === text ? pending.clientTurnId : crypto.randomUUID();
    setPending({ clientTurnId, text });
    setStatus("sending");
    try {
      const step = await api("POST /turn", { body: { roundId, clientTurnId, text } });
      setDraft("");
      setPending(null);
      addStep(step, { key: clientTurnId, turn: { seq: -1, speaker: "user", text } });
    } catch (e) {
      const canRetry = !(e instanceof ApiRequestError && (e.code === "rate_limited" || e.code === "invalid_input"));
      setProblem({ message: errorMessage(e), canRetry });
      setStatus("active");
    }
  }

  function onAnswerKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void send();
    }
  }

  function endRound() {
    setStatus("ended");
    setProblem(null);
    setFocusTarget("end");
    const answered = items.some((it) => "turn" in it && it.turn.speaker === "user");
    void scoreRound(roundId, answered);
  }

  function pause() {
    setStatus("paused");
    setFocusTarget("end");
  }

  function resume() {
    setStatus("active");
    setFocusTarget("answer");
  }

  function closeDrawer() {
    setDrawerOpen(false);
    drawerButtonRef.current?.focus();
  }

  const inRound = status === "active" || status === "sending" || status === "paused";
  const exhibits = caseState.status === "ready" ? [...caseState.data.exhibits].sort((a, b) => a.number - b.number) : [];
  const words = wordCount(draft);

  /** Round 1's Clarity, when this is a later scored round of the same case. */
  function firstRound(current: string | null): number | null {
    if (caseState.status !== "ready") return null;
    const scored = caseState.data.rounds
      .filter((r) => r.clarity != null)
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    const first = scored[0];
    return scored.length >= 2 && first && first.id !== current ? (first.clarity ?? null) : null;
  }
  let firstAdjudicator = true;

  return (
    <div className="rehearsal">
      <p className="rehearsal__back">
        <Link to={`/cases/${caseId}`}>Back to your case</Link>
      </p>
      <div className="rehearsal__header">
        <div>
          <h1 className="rehearsal__title">Practice round</h1>
          {status !== "intro" && status !== "starting" && <p className="rehearsal__phase">{phaseLine(phase)}</p>}
        </div>
      </div>

      <div className="rehearsal__tools">
        {exhibits.length > 0 && (
          <button
            className="button button--secondary button--small"
            type="button"
            ref={drawerButtonRef}
            aria-expanded={drawerOpen}
            aria-controls="exhibit-drawer"
            onClick={() => (drawerOpen ? closeDrawer() : setDrawerOpen(true))}
          >
            Exhibits ({exhibits.length})
          </button>
        )}
        {(status === "active" || status === "sending") && (
          <button className="button button--secondary button--small" type="button" onClick={pause} disabled={status === "sending"}>
            Pause
          </button>
        )}
        {inRound && (
          <button className="button button--secondary button--small" type="button" onClick={endRound}>
            End round
          </button>
        )}
      </div>

      {drawerOpen && (
        <section
          className="drawer"
          id="exhibit-drawer"
          aria-labelledby="drawer-title"
        >
          <div className="drawer__head">
            <h2 id="drawer-title" className="drawer__title" ref={drawerTitleRef} tabIndex={-1}>
              Your exhibits
            </h2>
            <button className="link-button" type="button" onClick={closeDrawer}>
              Close
            </button>
          </div>
          <ul className="exhibit-list">
            {exhibits.map((x) => (
              <li key={x.id} className="exhibit-list__item">
                <span className="exhibit-tab">Exhibit {x.number}</span>
                <span className="exhibit-list__title">{x.title}</span>
                {x.date && (
                  <time className="exhibit-list__date" dateTime={x.date}>
                    {formatDay(x.date)}
                  </time>
                )}
                {x.fileUrl && (
                  <a
                    className="exhibit-list__open"
                    href={x.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`View exhibit ${x.number} (opens in a new tab)`}
                  >
                    View
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(status === "intro" || status === "starting") && (
        <div className="rehearsal__intro">
          <p>
            The adjudicator runs the hearing in the order the Landlord and Tenant Board uses. Type your answers. You can
            end the round at any time.
          </p>
          {isGuest && <p className="rehearsal__note">{GUEST_NOTE}</p>}
          {startProblem && (
            <div className="notice notice--error" role="alert">
              <p className="notice__title">The round didn't start</p>
              <p>{startProblem.message}</p>
              {startProblem.timelineFirst && <Link to={`/cases/${caseId}`}>Go to your timeline</Link>}
            </div>
          )}
          <button className="button" type="button" onClick={start} disabled={status === "starting"}>
            {status === "starting" ? "Starting the round" : "Start the round"}
          </button>
        </div>
      )}

      {items.length > 0 && (
        <div className="rehearsal__log" role="log" aria-label="Hearing transcript" ref={logRef}>
          {items.map((item) => {
            if ("referral" in item) return <ReferralCard key={item.key} referral={item.referral} cardRef={item.referral.kind === "crisis" ? crisisRef : undefined} />;
            const { turn } = item;
            const modifier = turn.speaker === "other_side" ? "other-side" : turn.speaker;
            const showRole = turn.speaker === "adjudicator" && firstAdjudicator;
            if (turn.speaker === "adjudicator") firstAdjudicator = false;
            return (
              <article key={item.key} className={`turn turn--${modifier}`}>
                <p className="turn__speaker">
                  {speakerName(turn.speaker)}
                  {showRole && <span className="turn__role">the Board member who decides</span>}
                </p>
                <p className="turn__text">{turn.text}</p>
              </article>
            );
          })}
          {status === "sending" && (
            <p className="rehearsal__waiting" role="status">
              Waiting for the reply
            </p>
          )}
        </div>
      )}

      {status === "paused" && (
        <div className="rehearsal__paused" ref={endRef} tabIndex={-1}>
          <p>The round is paused. Take the time you need.</p>
          <button className="button" type="button" onClick={resume}>
            Keep practicing
          </button>
        </div>
      )}

      {(status === "done" || status === "ended") && (
        <div className="rehearsal__end" ref={endRef} tabIndex={-1}>
          <h2>{status === "done" ? "The round is over" : "You ended the round"}</h2>
          {score.status === "loading" && (
            <p className="loading" role="status">
              Checking how clearly you spoke
            </p>
          )}
          {score.status === "none" && <p>You ended the round before answering, so there's nothing to score yet.</p>}
          {score.status === "error" && (
            <div className="notice notice--error" role="alert">
              <p className="notice__title">Your score didn't load</p>
              <p>{score.message}</p>
              <button className="button" type="button" onClick={() => void scoreRound(roundId, true)}>
                Try again
              </button>
            </div>
          )}
          {score.status === "ready" && (
            <>
              <ClarityCard score={score.data} firstRound={firstRound(roundId)} />
              <Survey metricsId={score.data.metricsId} />
            </>
          )}
          <div className="rehearsal__end-actions">
            <button
              className="button"
              type="button"
              onClick={() => {
                setItems([]);
                setRoundId(null);
                setScore({ status: "idle" });
                setStatus("intro");
              }}
            >
              Start a new round
            </button>
            <Link className="button button--secondary" to={`/cases/${caseId}`}>
              Back to your case
            </Link>
          </div>
        </div>
      )}

      {(status === "active" || status === "sending") && next && (
        <form
          className="rehearsal__dock"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          noValidate
        >
          {problem && (
            <div className="notice notice--error" role="alert">
              <p className="notice__title">Your answer wasn't sent</p>
              <p>{problem.message}</p>
              {problem.canRetry && <p className="rehearsal__retry-hint">Your answer is still in the box. Tap Send to try again.</p>}
            </div>
          )}
          <div className="field">
            <label className="field__label" htmlFor="answer">
              {answerLabel(next.turn)}
            </label>
            <textarea
              className="field__input rehearsal__answer"
              id="answer"
              ref={answerRef}
              rows={3}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (emptyError) setEmptyError(false);
              }}
              onKeyDown={onAnswerKey}
              aria-invalid={emptyError ? true : undefined}
              aria-describedby={emptyError ? "answer-budget answer-error" : "answer-budget"}
            />
            <p className={`rehearsal__budget${words > wordBudget(next) ? " rehearsal__budget--over" : ""}`} id="answer-budget">
              {budgetLine(words, next)}
            </p>
            {emptyError && (
              <p className="field__error" id="answer-error">
                Type your answer first.
              </p>
            )}
          </div>
          <button className="button" type="submit" disabled={status === "sending"}>
            {status === "sending" ? "Sending" : problem?.canRetry ? "Try again" : "Send"}
          </button>
        </form>
      )}
    </div>
  );
}

function ReferralCard(props: { referral: Referral; cardRef?: RefObject<HTMLDivElement | null> }) {
  const { referral } = props;
  const crisis = referral.kind === "crisis";
  return (
    <div className={`notice${crisis ? " notice--crisis" : ""}`} role="note" ref={props.cardRef} tabIndex={crisis ? -1 : undefined}>
      {!crisis && <p className="notice__title">Free legal help</p>}
      <p>{referral.text}</p>
      {referral.links.length > 0 && (
        <ul className="notice__links">
          {referral.links.map((link) => (
            <li key={link.url}>
              <a href={link.url} {...(link.url.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
