/** The practice round: speaker cards, typing or voice, the guard's cards, and the score at the end. */
import { useEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { Link, useParams } from "react-router";
import type { AiSpeaker, NextTurnInfo, Phase, Referral, RoundStepRes, ScoreRes, Turn } from "../../../api/contract";
import { GUEST_NOTE } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api, loadGuest } from "../api/client";
import { useCase } from "../api/useCase";
import { Mic, Pause, SkipForward, Square } from "lucide-react";
import { Button, ButtonLink } from "../components/Button";
import { ClarityCard } from "../components/ClarityCard";
import { Checkbox, TextField } from "../components/fields";
import { Notice } from "../components/notices";
import { Sheet } from "../components/overlays";
import { Survey } from "../components/Survey";
import { formatDay } from "../lib/dates";
import { answerLabel, budgetLine, phaseLine, speakerName, wordBudget, wordCount } from "../lib/hearing";
import { VOICE_NOTICE } from "../copy";
import {
  Listener,
  canListen,
  canSpeak,
  installOnDevice,
  listenProblem,
  loadVoices,
  onDeviceStatus,
  pickVoices,
  speak,
  stopSpeaking,
  unlockSpeech,
  type OnDevice,
  type Voicing,
} from "../voice/voice";

const READ_ALOUD_KEY = "shadowbox.readAloud";
/** The time now. Only event handlers and timers call it, never render. */
const nowMs = () => Date.now();
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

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
  const [pending, setPending] = useState<{ clientTurnId: string; text: string; spokenMs?: number } | null>(null);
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
  // ---- Voice ----------------------------------------------------------------
  const voiceIn = canListen();
  const voiceOut = canSpeak();
  const [micBlocked, setMicBlocked] = useState(false);
  const [listening, setListening] = useState(false);
  const [caption, setCaption] = useState({ settled: "", guessing: "" });
  const [listenSince, setListenSince] = useState(0);
  const [clockNow, setClockNow] = useState(0);
  const [voiceProblem, setVoiceProblem] = useState<string | null>(null);
  const [onDevice, setOnDevice] = useState<OnDevice>("unsupported");
  const [readAloud, setReadAloud] = useState(() => {
    try {
      return localStorage.getItem(READ_ALOUD_KEY) !== "off";
    } catch {
      return true;
    }
  });
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const listenerRef = useRef<Listener | null>(null);
  const voicesRef = useRef<Record<AiSpeaker, Voicing> | null>(null);
  const speechRun = useRef(0);
  const readAloudRef = useRef(readAloud);
  useEffect(() => {
    readAloudRef.current = readAloud;
  }, [readAloud]);
  const micOn = voiceIn && !micBlocked;

  useEffect(() => {
    if (voiceIn) void onDeviceStatus().then(setOnDevice);
    const listener = listenerRef;
    const run = speechRun;
    return () => {
      listener.current?.abort();
      run.current++; // cancels any reply still being read
      stopSpeaking();
    };
  }, [voiceIn]);

  // The listening clock, so the user sees time against the limit. It counts from the tap to talk.
  useEffect(() => {
    if (!listening) return;
    const timer = setInterval(() => setClockNow(nowMs()), 250);
    return () => clearInterval(timer);
  }, [listening]);
  const elapsed = Math.max(0, (clockNow - listenSince) / 1000);

  /** Reads the new replies in order. A newer run (or Skip) cancels the rest. */
  async function speakReplies(replies: { key: string; turn: Turn }[]) {
    if (!voiceOut || !readAloudRef.current || replies.length === 0) return;
    const run = ++speechRun.current;
    voicesRef.current ??= pickVoices(await loadVoices());
    for (const r of replies) {
      if (speechRun.current !== run) return;
      setSpeakingKey(r.key);
      await speak(r.turn.text, voicesRef.current[r.turn.speaker as AiSpeaker]);
    }
    if (speechRun.current === run) setSpeakingKey(null);
  }

  function skipSpeech() {
    speechRun.current++;
    stopSpeaking();
    setSpeakingKey(null);
  }

  function toggleReadAloud(on: boolean) {
    readAloudRef.current = on;
    setReadAloud(on);
    try {
      localStorage.setItem(READ_ALOUD_KEY, on ? "on" : "off");
    } catch {
      // storage off: the switch still works for this visit
    }
    if (!on) skipSpeech();
  }

  function startListening() {
    skipSpeech(); // the mic never listens over a reply
    setVoiceProblem(null);
    setProblem(null);
    setCaption({ settled: "", guessing: "" });
    const listener = new Listener({
      onDevice: onDevice === "available",
      onText: (settled, guessing) => setCaption({ settled, guessing }),
      onProblem: (code) => {
        const found = listenProblem(code);
        if (!found) return;
        listenerRef.current?.abort();
        listenerRef.current = null;
        setListening(false);
        setVoiceProblem(found.message);
        if (found.blocksMic) setMicBlocked(true);
        setFocusTarget("answer");
      },
    });
    try {
      listener.start();
    } catch {
      setVoiceProblem("Speech stopped working. Try again, or type your answer.");
      return;
    }
    listenerRef.current = listener;
    const now = nowMs();
    setListenSince(now);
    setClockNow(now);
    setListening(true);
  }

  async function stopListening() {
    const listener = listenerRef.current;
    if (!listener) return;
    listenerRef.current = null;
    setListening(false);
    const { text, spokenMs } = await listener.stop();
    if (!text) {
      setVoiceProblem("We didn't catch that. Try again, or type your answer.");
      return;
    }
    setDraft(text); // stays in the box if sending fails
    await send({ text, spokenMs });
  }

  function stopVoice() {
    listenerRef.current?.abort();
    listenerRef.current = null;
    setListening(false);
    skipSpeech();
  }

  async function keepSpeechOnDevice() {
    await installOnDevice();
    setOnDevice(await onDeviceStatus());
  }
  // ---------------------------------------------------------------------------

  const answerRef = useRef<HTMLTextAreaElement>(null);
  const crisisRef = useRef<HTMLElement>(null);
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
    void speakReplies(added.filter((it): it is { key: string; turn: Turn } => "turn" in it && it.turn.speaker !== "user"));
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
    if (voiceOut && readAloudRef.current) unlockSpeech(); // iOS speaks only after a tap
    setStatus("starting");
    setStartProblem(null);
    try {
      const step = await api("POST /rounds", { body: { caseId, mode: micOn ? "voice" : "typed" } });
      setRoundId(step.roundId);
      setItems([]);
      addStep(step);
    } catch (e) {
      const message = errorMessage(e);
      setStartProblem({ message, timelineFirst: e instanceof ApiRequestError && e.code === "invalid_input" });
      setStatus("intro");
    }
  }

  async function send(spoken?: { text: string; spokenMs: number }) {
    const text = (spoken?.text ?? draft).trim();
    if (!text) {
      setEmptyError(true);
      answerRef.current?.focus();
      return;
    }
    if (!roundId) return;
    skipSpeech(); // answering ends any reply still being read
    setEmptyError(false);
    setProblem(null);
    setVoiceProblem(null);
    // Same text after a failure: reuse the id (and the spoken time), so the server never saves the turn twice.
    const same = pending?.text === text ? pending : null;
    const clientTurnId = same?.clientTurnId ?? crypto.randomUUID();
    const spokenMs = spoken?.spokenMs ?? same?.spokenMs;
    setPending({ clientTurnId, text, ...(spokenMs != null ? { spokenMs } : {}) });
    setStatus("sending");
    try {
      const step = await api("POST /turn", { body: { roundId, clientTurnId, text, ...(spokenMs != null ? { spokenMs } : {}) } });
      setDraft("");
      setPending(null);
      addStep(step, { key: clientTurnId, turn: { seq: -1, speaker: "user", text, ...(spokenMs != null ? { spokenMs } : {}) } });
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
    stopVoice();
    setStatus("ended");
    setProblem(null);
    setFocusTarget("end");
    const answered = items.some((it) => "turn" in it && it.turn.speaker === "user");
    void scoreRound(roundId, answered);
  }

  function pause() {
    stopVoice();
    setStatus("paused");
    setFocusTarget("end");
  }

  function resume() {
    setStatus("active");
    setFocusTarget("answer");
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
  const firstAdjudicatorKey = items.find((it) => "turn" in it && it.turn.speaker === "adjudicator")?.key;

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
          <Button variant="secondary" aria-haspopup="dialog" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}>
            Exhibits ({exhibits.length})
          </Button>
        )}
        {(status === "active" || status === "sending") && (
          <Button variant="secondary" icon={<Pause className="sb-icon" />} onClick={pause} disabled={status === "sending"}>
            Pause
          </Button>
        )}
        {inRound && (
          <Button variant="secondary" onClick={endRound}>
            End round
          </Button>
        )}
        {speakingKey && (
          <Button variant="secondary" icon={<SkipForward className="sb-icon" />} onClick={skipSpeech}>
            Skip
          </Button>
        )}
        {voiceOut && (
          <Checkbox
            className="rehearsal__switch"
            role="switch"
            label="Read replies aloud"
            checked={readAloud}
            onChange={(e) => toggleReadAloud(e.target.checked)}
          />
        )}
      </div>

      <Sheet title="Your exhibits" open={drawerOpen} onClose={() => setDrawerOpen(false)}>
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
      </Sheet>

      {(status === "intro" || status === "starting") && (
        <div className="rehearsal__intro">
          <p>
            The adjudicator runs the hearing in the order the Landlord and Tenant Board uses.{" "}
            {micOn ? "Speak or type your answers." : "Type your answers."} You can end the round at any time.
          </p>
          {isGuest && <p className="rehearsal__note">{GUEST_NOTE}</p>}
          {micOn && (
            <div className="rehearsal__voice">
              <p className="rehearsal__note">{VOICE_NOTICE}</p>
              {onDevice === "available" && <p className="rehearsal__note">This browser turns your speech into text on this device.</p>}
              {(onDevice === "downloadable" || onDevice === "downloading") && (
                <Button variant="secondary" onClick={() => void keepSpeechOnDevice()}>
                  Keep my speech on this device
                </Button>
              )}
            </div>
          )}
          {startProblem && (
            <Notice kind="error" title="The round didn't start">
              <p>{startProblem.message}</p>
              {startProblem.timelineFirst && (
                <p>
                  <Link to={`/cases/${caseId}`}>Go to your timeline</Link>
                </p>
              )}
            </Notice>
          )}
          <Button onClick={start} loading={status === "starting"}>
            {status === "starting" ? "Starting the round…" : "Start the round"}
          </Button>
        </div>
      )}

      {items.length > 0 && (
        <div className="rehearsal__log" role="log" aria-label="Hearing transcript" ref={logRef}>
          {items.map((item) => {
            if ("referral" in item)
              return <ReferralCard key={item.key} referral={item.referral} ref={item.referral.kind === "crisis" ? crisisRef : undefined} />;
            const { turn } = item;
            const modifier = turn.speaker === "other_side" ? "other-side" : turn.speaker;
            const showRole = item.key === firstAdjudicatorKey;
            return (
              <article key={item.key} className={`turn turn--${modifier}`}>
                <p className="turn__speaker">
                  {speakerName(turn.speaker)}
                  {showRole && <span className="turn__role">the Board member who decides</span>}
                  {speakingKey === item.key && <span className="turn__status">Speaking</span>}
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
          <Button onClick={resume}>Keep practicing</Button>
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
            <Notice
              kind="error"
              title="Your score didn't load"
              level={3}
              actions={
                <Button variant="secondary" onClick={() => void scoreRound(roundId, true)}>
                  Try again
                </Button>
              }
            >
              <p>{score.message}</p>
            </Notice>
          )}
          {score.status === "ready" && (
            <>
              <ClarityCard score={score.data} firstRound={firstRound(roundId)} />
              <Survey metricsId={score.data.metricsId} />
            </>
          )}
          <div className="rehearsal__end-actions">
            <Button
              onClick={() => {
                setItems([]);
                setRoundId(null);
                setScore({ status: "idle" });
                setStatus("intro");
              }}
            >
              Start a new round
            </Button>
            <ButtonLink variant="secondary" to={`/cases/${caseId}`}>
              Back to your case
            </ButtonLink>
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
            <Notice kind="error" title="Your answer wasn't sent">
              <p>{problem.message}</p>
              {problem.canRetry && <p className="rehearsal__retry-hint">Your answer is still in the box. Tap Send to try again.</p>}
            </Notice>
          )}
          {voiceProblem && (
            <p className="rehearsal__voice-problem" role="alert">
              {voiceProblem}
            </p>
          )}
          {listening && (
            <p className="rehearsal__caption" aria-label="What we heard so far">
              <span className="rehearsal__clock" aria-hidden="true">
                {clock(elapsed)} of {clock(next.timeLimitSec)}
              </span>{" "}
              {caption.settled} <span className="rehearsal__guess">{caption.guessing}</span>
            </p>
          )}
          <TextField
            multiline
            id="answer"
            ref={answerRef}
            className="rehearsal__answer"
            label={answerLabel(next.turn)}
            rows={2}
            value={draft}
            readOnly={listening}
            enterKeyHint="send"
            autoCapitalize="sentences"
            onChange={(e) => {
              setDraft(e.target.value);
              if (emptyError) setEmptyError(false);
            }}
            onKeyDown={onAnswerKey}
            count={<span className={words > wordBudget(next) ? "rehearsal__over" : undefined}>{budgetLine(words, next)}</span>}
            error={emptyError ? "Type your answer first." : undefined}
          />
          <div className="rehearsal__actions">
            {micOn && (
              <Button
                className={listening ? "mic mic--on" : "mic"}
                icon={listening ? <Square className="sb-icon" /> : <Mic className="sb-icon" />}
                onClick={() => void (listening ? stopListening() : startListening())}
                disabled={status === "sending" || speakingKey !== null}
                aria-pressed={listening}
                aria-describedby={speakingKey && !listening ? "mic-wait" : undefined}
              >
                {listening ? "Tap to stop" : "Tap to talk"}
              </Button>
            )}
            <Button variant={micOn ? "secondary" : "primary"} type="submit" loading={status === "sending"} disabled={listening}>
              {status === "sending" ? "Sending…" : problem?.canRetry ? "Try again" : "Send"}
            </Button>
          </div>
          {micOn && speakingKey && !listening && (
            <p className="rehearsal__hint" id="mic-wait">
              The mic turns on after the reply, or tap Skip.
            </p>
          )}
        </form>
      )}
    </div>
  );
}

function ReferralCard({ referral, ref }: { referral: Referral; ref?: Ref<HTMLElement> }) {
  const crisis = referral.kind === "crisis";
  return (
    <Notice
      kind={crisis ? "crisis" : "help"}
      title={crisis ? undefined : "Free legal help"}
      role="note"
      ref={crisis ? ref : undefined}
      focusable={crisis}
      fresh
      links={referral.links.map((link) => ({ label: link.label, href: link.url, external: link.url.startsWith("http") }))}
    >
      <p>{referral.text}</p>
    </Notice>
  );
}
