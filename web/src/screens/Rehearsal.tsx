import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { Link, useParams } from "react-router";
import type { NextTurnInfo, Phase, Referral, RoundStepRes, Turn } from "../../../api/contract";
import { GUEST_NOTE } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api, loadGuest } from "../api/client";
import { answerLabel, phaseLine, speakerName } from "../lib/hearing";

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
  }

  function resume() {
    setStatus("active");
    setFocusTarget("answer");
  }

  const inRound = status === "active" || status === "sending" || status === "paused";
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
        {inRound && (
          <button className="button button--secondary button--small" type="button" onClick={endRound}>
            End round
          </button>
        )}
      </div>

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
        <div className="rehearsal__paused">
          <p>The round is paused. Take the time you need.</p>
          <button className="button" type="button" onClick={resume}>
            Keep practicing
          </button>
        </div>
      )}

      {(status === "done" || status === "ended") && (
        <div className="rehearsal__end" ref={endRef} tabIndex={-1}>
          <h2>{status === "done" ? "The round is over" : "You ended the round"}</h2>
          <div className="rehearsal__end-actions">
            <button className="button" type="button" onClick={() => { setItems([]); setRoundId(null); setStatus("intro"); }}>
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
              aria-describedby={emptyError ? "answer-error" : undefined}
            />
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
