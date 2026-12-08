/**
 * Before a round: the brief (how the practice runs and what the score listens for, with
 * the real marks) and the first-time microphone check, so the mic is sorted before the
 * adjudicator speaks, never in the middle of an answer.
 */
import { useEffect, useId, useRef, useState } from "react";
import { CircleCheck, Keyboard, Lock, Mic, RotateCcw } from "lucide-react";
import { GUEST_NOTE, SCORE_CAPTION } from "../../../api/contract";
import { VOICE_NOTICE } from "../copy";
import { Listener, canListen, installOnDevice, listenProblem, onDeviceStatus, type OnDevice } from "../voice/voice";
import { Button } from "./Button";
import { Sheet } from "./overlays";

const MODE_KEY = "shadowbox.answerMode";

export type AnswerMode = "voice" | "typed";

/** The way this device answered last time, once the microphone check has been done. */
export function savedMode(): AnswerMode | null {
  try {
    const mode = localStorage.getItem(MODE_KEY);
    return mode === "voice" || mode === "typed" ? mode : null;
  } catch {
    return null;
  }
}

function saveMode(mode: AnswerMode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // storage off: the check runs again next time
  }
}

/** How a round runs and the four things the score listens for, with Start round N. Delivery only. */
export function RoundBrief(props: { round: number; isGuest: boolean; onStart: () => void; onType: () => void; compact?: boolean }) {
  const titleId = useId();
  const checks = (
    <dl className="sb-brief__list">
      <div className="sb-brief__item">
        <dt>Dates</dt>
        <dd>
          <span>Say when it happened.</span>
          <span className="sb-brief__eg">
            “The heat stopped on <mark className="date-mark date-mark--fresh">November 3</mark>.”
          </span>
        </dd>
      </div>
      <div className="sb-brief__item">
        <dt>Exhibits</dt>
        <dd>
          <span>Name the exhibit when you mention your evidence.</span>
          <span className="sb-brief__eg">
            “My text to him is <span className="exhibit-tab exhibit-tab--fresh">Exhibit 1</span>.”
          </span>
        </dd>
      </div>
      <div className="sb-brief__item">
        <dt>Answers</dt>
        <dd>
          <span>Answer the question in your first sentence, then explain.</span>
        </dd>
      </div>
      <div className="sb-brief__item">
        <dt>Time</dt>
        <dd>
          <span>Keep your opening under 3 minutes and each answer under 1.</span>
        </dd>
      </div>
    </dl>
  );
  return (
    <section className="sb-brief" aria-labelledby={titleId}>
      <h2 id={titleId} className="sb-brief__title">
        {props.compact ? "Practice" : "Before you start"}
      </h2>
      {props.compact ? (
        <details className="sb-brief__more">
          <summary>How your score works</summary>
          <h3 className="sb-brief__sub">What your score listens for</h3>
          {checks}
        </details>
      ) : (
        <>
          <p className="sb-brief__lead">The adjudicator runs your practice in the same order as a real LTB hearing. You can pause at any time.</p>
          <h3 className="sb-brief__sub">What your score listens for</h3>
          {checks}
        </>
      )}
      <p className="sb-brief__note">
        <Lock className="sb-icon" />
        <span>{SCORE_CAPTION}</span>
      </p>
      {props.isGuest && <p className="sb-brief__note">{GUEST_NOTE}</p>}
      <div className="sb-brief__actions">
        <Button size="lg" full icon={<Mic className="sb-icon" />} onClick={props.onStart}>
          {`Start round ${props.round}`}
        </Button>
        <Button variant="quiet" icon={<Keyboard className="sb-icon" />} onClick={props.onType}>
          Type my answers instead
        </Button>
      </div>
    </section>
  );
}

type CheckState = "ask" | "check" | "silent" | "heard" | "denied" | "unsupported";

/**
 * The first-time microphone check, in a sheet: why, then the browser's own prompt, then the
 * person sees their own words. Nothing from the check is saved. Typing is always there.
 */
export function MicSetup(props: { open: boolean; onClose: () => void; onDone: (mode: AnswerMode) => void }) {
  const [state, setState] = useState<CheckState>(() => (canListen() ? "ask" : "unsupported"));
  const [words, setWords] = useState({ settled: "", guessing: "" });
  const [onDevice, setOnDevice] = useState<OnDevice>("unsupported");
  const listener = useRef<Listener | null>(null);

  useEffect(() => {
    if (canListen()) void onDeviceStatus().then(setOnDevice);
    return () => listener.current?.abort();
  }, []);

  // After 8 quiet seconds the hint changes. The check never fails loudly.
  useEffect(() => {
    if (state !== "check") return;
    const timer = setTimeout(() => setState((s) => (s === "check" ? "silent" : s)), 8000);
    return () => clearTimeout(timer);
  }, [state]);

  function allow() {
    setWords({ settled: "", guessing: "" });
    const l = new Listener({
      onDevice: onDevice === "available",
      onText: (settled, guessing) => {
        setWords({ settled, guessing });
        if (settled.trim()) {
          setState("heard");
          listener.current?.abort();
          listener.current = null;
        }
      },
      onProblem: (code) => {
        const found = listenProblem(code);
        if (!found) return;
        listener.current?.abort();
        listener.current = null;
        setState(found.blocksMic ? "denied" : "silent");
      },
    });
    try {
      l.start();
    } catch {
      setState("denied");
      return;
    }
    listener.current = l;
    setState("check");
  }

  function finish(mode: AnswerMode) {
    listener.current?.abort();
    listener.current = null;
    saveMode(mode);
    props.onDone(mode);
  }

  async function keepOnDevice() {
    await installOnDevice();
    setOnDevice(await onDeviceStatus());
  }

  const typeButton = (label: string) => (
    <Button variant="quiet" icon={<Keyboard className="sb-icon" />} onClick={() => finish("typed")}>
      {label}
    </Button>
  );

  return (
    <Sheet title="Check your microphone" open={props.open} onClose={props.onClose}>
      <div className="sb-miccheck">
        {state === "ask" && (
          <>
            <p className="sb-miccheck__text">{VOICE_NOTICE}</p>
            <p className="sb-miccheck__text">Shadowbox only gets the words, never a recording.</p>
            {onDevice === "available" && <p className="sb-miccheck__fine">This browser turns your speech into text on this device.</p>}
            {(onDevice === "downloadable" || onDevice === "downloading") && (
              <Button variant="secondary" onClick={() => void keepOnDevice()}>
                Keep my speech on this device
              </Button>
            )}
            <p className="sb-miccheck__fine">Your browser will ask to use the microphone next.</p>
            <div className="sb-miccheck__actions">
              <Button size="lg" full icon={<Mic className="sb-icon" />} onClick={allow}>
                Turn on the microphone
              </Button>
              {typeButton("Type my answers instead")}
            </div>
          </>
        )}
        {state === "unsupported" && (
          <>
            <p className="sb-miccheck__text">
              Speaking doesn't work in this browser. You can type your answers, and your score works the same way. To speak, open Shadowbox in
              Chrome or Safari.
            </p>
            <div className="sb-miccheck__actions">
              <Button size="lg" full icon={<Keyboard className="sb-icon" />} onClick={() => finish("typed")}>
                Type my answers
              </Button>
            </div>
          </>
        )}
        {state === "denied" && (
          <>
            <p className="sb-miccheck__text">
              That's fine. You can type your answers, and your score works the same way. To speak later, allow the microphone for this site in
              your browser's settings, then try again.
            </p>
            <div className="sb-miccheck__actions">
              <Button size="lg" full icon={<Keyboard className="sb-icon" />} onClick={() => finish("typed")}>
                Type my answers
              </Button>
              <Button variant="quiet" icon={<RotateCcw className="sb-icon" />} onClick={allow}>
                Try the microphone again
              </Button>
            </div>
          </>
        )}
        {(state === "check" || state === "silent" || state === "heard") && (
          <>
            <p className="sb-miccheck__text">Say a sentence out loud, like your name and your unit number.</p>
            <div className={state === "heard" ? "sb-miccheck__stage sb-miccheck__stage--heard" : "sb-miccheck__stage"}>
              {words.settled || words.guessing ? (
                <p className="sb-miccheck__words" aria-live="polite">
                  {words.settled}
                  {words.guessing && <span className="sb-miccheck__interim">{(words.settled ? " " : "") + words.guessing}</span>}
                </p>
              ) : (
                <p className="sb-miccheck__words sb-miccheck__words--empty">Your words will show here.</p>
              )}
            </div>
            {state === "heard" ? (
              <p className="sb-miccheck__heard" role="status">
                <CircleCheck className="sb-icon" />
                We can hear you.
              </p>
            ) : (
              <p className="sb-miccheck__fine" role="status">
                {state === "silent" ? "Still nothing. Check the mic isn't muted, or type instead." : "Listening… Nothing from this check is saved."}
              </p>
            )}
            <div className="sb-miccheck__actions">
              <Button size="lg" full disabled={state !== "heard"} onClick={() => finish("voice")}>
                {state === "heard" ? "Sounds good" : "Waiting to hear you"}
              </Button>
              {typeButton("Type my answers instead")}
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
