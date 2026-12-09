/**
 * The round's own pieces: the hearing table on the cover (who is speaking), the part track,
 * the record (each turn with its timecode, nameplate and words, the person's dates and
 * exhibits marked), and the answer dock with the mic set in a well, or typing. On a laptop,
 * also the line now being answered, large above the record, and the case's own page beside it.
 */
import { useId, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { Keyboard, Mic, MicOff, SkipForward, Square } from "lucide-react";
import type { Exhibit, Phase, Speaker, TimelineEvent } from "../../../api/contract";
import { byDay, hearingLine, shortDay } from "../lib/dates";
import { PHASES, markParts, timecode } from "../lib/hearing";
import { Button, Spinner } from "./Button";
import { ExhibitItem, ExhibitList, Stub, docKind } from "./casebits";
import { TextField } from "./fields";

const SEATS: Speaker[] = ["other_side", "adjudicator", "user"];
const SEAT_NAMES: Record<Speaker, string> = { adjudicator: "Adjudicator", other_side: "Landlord's rep", user: "You" };
const SPEAKER_NAMES: Record<Speaker, string> = { adjudicator: "Adjudicator", other_side: "Landlord's representative", user: "You" };

/**
 * Three placards on a long table: the landlord's representative, the adjudicator on a dais,
 * and you. Whoever is speaking is lit, and a polite live region says it in words.
 */
export function HearingTable(props: { speaking: Speaker | null; listening: boolean }) {
  const on = props.speaking;
  const said =
    on === "user" ? (props.listening ? "You're answering." : "Your turn to answer.") : on ? `${SPEAKER_NAMES[on]} is speaking.` : "";
  return (
    <div className="sb-room">
      <ul className="sb-room__seats" aria-label="Who is in the hearing">
        {SEATS.map((k) => {
          const isOn = on === k;
          const cls = ["sb-seat", `sb-seat--${k}`, isOn && "sb-seat--on", isOn && k === "user" && props.listening && "sb-seat--listening"];
          return (
            <li key={k} className={cls.filter(Boolean).join(" ")} aria-current={isOn ? "true" : undefined}>
              <span className="sb-seat__voice" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </span>
              <span className="sb-seat__card">{SEAT_NAMES[k]}</span>
            </li>
          );
        })}
      </ul>
      <span className="sb-room__table" aria-hidden="true" />
      <p className="sb-visually-hidden" aria-live="polite">
        {said}
      </p>
    </div>
  );
}

/** Where the hearing is: the current part by name, what's next, and a segment for each part. */
export function PhaseTrack(props: { phase: Phase }) {
  const index = Math.max(
    0,
    PHASES.findIndex((p) => p.id === props.phase),
  );
  const current = PHASES[index]!;
  const next = PHASES[index + 1];
  return (
    <nav className="sb-phases" aria-label="Parts of the hearing">
      <p className="sb-phases__now">
        <span className="sb-phases__current">
          <span className="sb-phases__count">{`Part ${index + 1} of ${PHASES.length}: `}</span>
          {current.label}
        </span>
        <span className="sb-phases__next">{next ? `Next: ${next.label}` : "Last part"}</span>
      </p>
      <ol className="sb-phases__track" style={{ "--sb-phase-count": PHASES.length } as CSSProperties}>
        {PHASES.map((p, i) => {
          const state = i < index ? "done" : i === index ? "current" : "next";
          return (
            <li key={p.id} className={`sb-phases__step sb-phases__step--${state}`} aria-current={state === "current" ? "step" : undefined}>
              <span className="sb-visually-hidden">
                {p.label}
                {state === "done" ? ", done" : state === "current" ? ", now" : ""}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** The person's own words with their dates and exhibit numbers marked. `fresh` draws the marks as they're heard. */
export function Marked(props: { text: string; fresh?: boolean }) {
  return (
    <>
      {markParts(props.text).map((p, i) =>
        typeof p === "string" ? (
          p
        ) : "date" in p ? (
          <mark key={i} className={props.fresh ? "date-mark date-mark--fresh" : "date-mark"}>
            {p.date}
          </mark>
        ) : (
          <span key={i} className={props.fresh ? "exhibit-tab exhibit-tab--fresh" : "exhibit-tab"}>
            {p.exhibit}
          </span>
        ),
      )}
    </>
  );
}

/**
 * One entry in the record: when it started, who spoke (on a nameplate), and what they said.
 * Only the person's own turns are marked.
 */
export function Turn(props: {
  speaker: Speaker;
  seconds?: number;
  text: string;
  /** Words still being guessed while the mic is open. */
  interim?: string;
  role?: string;
  status?: "speaking" | "listening";
  fresh?: boolean;
}) {
  const name = SPEAKER_NAMES[props.speaker];
  const listening = props.status === "listening";
  const cls = ["sb-turn", `sb-turn--${props.speaker}`, props.status && `sb-turn--${props.status}`, props.fresh && "sb-turn--fresh"];
  return (
    <article className={cls.filter(Boolean).join(" ")} aria-label={name} aria-live={listening ? "polite" : undefined}>
      <div className="sb-turn__time">{props.seconds !== undefined && <time>{timecode(props.seconds)}</time>}</div>
      <div className="sb-turn__main">
        <div className="sb-turn__head">
          <span className={`sb-plate sb-plate--${props.speaker}`}>{name}</span>
          {props.role && <span className="sb-turn__role">{props.role}</span>}
          {props.status === "speaking" && (
            <span className="sb-turn__status">
              <span className="sb-eq" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              Speaking
            </span>
          )}
          {listening && (
            <span className="sb-turn__status">
              <Mic className="sb-icon" />
              Listening
            </span>
          )}
        </div>
        <p className="sb-turn__text">
          {props.speaker === "user" ? <Marked text={props.text} fresh={props.fresh} /> : props.text}
          {props.interim && <span className="sb-turn__interim">{(props.text ? " " : "") + props.interim}</span>}
          {listening && <span className="sb-turn__caret" aria-hidden="true" />}
        </p>
      </div>
    </article>
  );
}

/** The record of a round: one sheet with a timecode margin. Help and crisis notices sit in its text column. */
export function Transcript({ children, ref }: { children: ReactNode; ref?: Ref<HTMLElement> }) {
  return (
    <section ref={ref} className="sb-transcript" role="log" aria-label="Hearing transcript">
      {children}
    </section>
  );
}

type DockState = "ready" | "listening" | "waiting" | "speaking";

const MIC: Record<DockState, { label: string; icon: ReactNode }> = {
  ready: { label: "Start answering", icon: <Mic className="sb-icon" /> },
  listening: { label: "Stop and send your answer", icon: <Square className="sb-icon" /> },
  waiting: { label: "Waiting for the reply", icon: <Spinner /> },
  speaking: { label: "The mic is off while the reply plays", icon: <MicOff className="sb-icon" /> },
};

const HINTS: Record<DockState, string> = {
  ready: "Tap the mic and answer out loud.",
  listening: "Listening. Tap again when you're done.",
  waiting: "Getting the reply…",
  speaking: "The mic is off while they speak.",
};

/** The time against the limit: "0:41 left", or "+0:12 over" in ink. It never stops anyone. */
function Clock(props: { left: number; limit: number }) {
  const over = props.left < 0;
  const shown = timecode(Math.abs(props.left));
  return (
    <p className="sb-dock__time" role="timer" aria-label={over ? `${shown} over the ${timecode(props.limit)} limit` : `${shown} left`}>
      <span className="sb-dock__clock">{over ? `+${shown}` : shown}</span>
      <span className="sb-dock__limit">{over ? "over" : "left"}</span>
    </p>
  );
}

/**
 * The bar pinned to the bottom of a round: who you're answering, the time or the word count,
 * and the mic (voice) or the answer box (typed). Typing works in every state but waiting.
 */
export function AnswerDock(props: {
  state: DockState;
  mode: "voice" | "typed";
  answering: string;
  timeLeftSec: number;
  timeLimitSec: number;
  /** Typed mode: the word count against the budget, in words. */
  budget: ReactNode;
  hint?: string | null;
  canUseMic: boolean;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onMic: () => void;
  onSkip: () => void;
  onToggleMode: () => void;
  emptyError?: boolean;
  answerRef?: Ref<HTMLTextAreaElement>;
}) {
  const { state, answerRef } = props;
  if (props.mode === "typed") {
    const sendKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
      // The return key says Send, so it sends; Shift and return adds a line.
      if (e.key !== "Enter" || e.shiftKey || e.altKey || e.nativeEvent.isComposing) return;
      e.preventDefault();
      if (state !== "waiting") props.onSend();
    };
    return (
      <section className="sb-dock" aria-label="Your answer">
        <div className="sb-dock__typed sb-dock__body" key="typed">
          <TextField
            multiline
            id="answer"
            ref={answerRef}
            className="rehearsal__answer"
            label={props.answering}
            rows={3}
            enterKeyHint="send"
            autoCapitalize="sentences"
            value={props.value}
            onChange={(e) => props.onChange(e.target.value)}
            onKeyDown={sendKey}
            count={props.budget}
            error={props.emptyError ? "Type your answer first." : undefined}
          />
          {props.hint && (
            <p className="sb-dock__hint" role="alert">
              {props.hint}
            </p>
          )}
          <div className="sb-dock__row">
            {props.canUseMic ? (
              <Button variant="quiet" icon={<Mic className="sb-icon" />} onClick={props.onToggleMode}>
                Use the mic
              </Button>
            ) : (
              <span aria-hidden="true" />
            )}
            <Button loading={state === "waiting"} onClick={props.onSend}>
              {state === "waiting" ? "Sending…" : "Send answer"}
            </Button>
          </div>
        </div>
      </section>
    );
  }
  const mic = MIC[state];
  return (
    <section className="sb-dock" aria-label="Your answer">
      <div className="sb-dock__status">
        <p className="sb-dock__who">{props.answering}</p>
        <Clock left={props.timeLeftSec} limit={props.timeLimitSec} />
      </div>
      <div className="sb-dock__controls sb-dock__body" key="voice">
        <button type="button" className="sb-dock__tool" onClick={props.onToggleMode} disabled={state === "waiting"}>
          <Keyboard className="sb-icon" />
          <span>Type instead</span>
        </button>
        <button
          type="button"
          className="sb-mic"
          data-state={state}
          aria-label={mic.label}
          aria-pressed={state === "listening"}
          disabled={state === "waiting" || state === "speaking"}
          onClick={props.onMic}
        >
          {mic.icon}
        </button>
        {state === "speaking" ? (
          <button type="button" className="sb-dock__tool" onClick={props.onSkip}>
            <SkipForward className="sb-icon" />
            <span>Skip</span>
          </button>
        ) : (
          <span aria-hidden="true" />
        )}
      </div>
      <p className="sb-dock__hint" aria-live="polite">
        {props.hint ?? HINTS[state]}
      </p>
    </section>
  );
}

/**
 * On a laptop, the line now being answered, large above the record, so it reads like a caption.
 * The record holds the same line, so screen readers skip this copy.
 */
export function CurrentLine(props: { speaker: Speaker; text: string }) {
  return (
    <p className="sb-now" aria-hidden="true">
      <span className="sb-now__who">{SPEAKER_NAMES[props.speaker]}</span>
      <span className="sb-now__text">{props.text}</span>
    </p>
  );
}

/**
 * A laptop's left page during a round: the hearing day, the checked timeline and the exhibits,
 * to glance at while answering, as the open binder shows them. It follows the record in reading
 * order; on a phone the exhibits are a tap away in More instead.
 */
export function CasePage(props: { hearingDate?: string; today: string; events: TimelineEvent[]; exhibits: Exhibit[] }) {
  const titleId = useId();
  const events = byDay(props.events.filter((e) => e.approved));
  return (
    // Shown only on a laptop, where it scrolls on its own: focusable, so the keys can scroll it.
    <aside className="sb-casepage" aria-labelledby={titleId} tabIndex={0}>
      <h2 id={titleId} className="sb-visually-hidden">
        Your case
      </h2>
      {props.hearingDate && (
        <div className="sb-casepage__day">
          <Stub date={props.hearingDate} small />
          <p>{hearingLine(props.hearingDate, props.today, true).text}</p>
        </div>
      )}
      {events.length > 0 && (
        <>
          <h3 className="sb-casepage__title">Your timeline</h3>
          <ol className="sb-casepage__events">
            {events.map((e) => (
              <li key={e.id}>
                <time dateTime={e.date}>{shortDay(e.date)}</time>
                <span>{e.what}</span>
                {e.exhibitNumber !== undefined && <span className="sb-casepage__exhibit">Exhibit {e.exhibitNumber}</span>}
              </li>
            ))}
          </ol>
        </>
      )}
      {props.exhibits.length > 0 && (
        <>
          <h3 className="sb-casepage__title">Your exhibits</h3>
          <ExhibitList label="Your exhibits">
            {props.exhibits.map((x) => (
              <ExhibitItem
                key={x.id}
                number={x.number}
                kind={docKind(x.fileUrl ?? x.title)}
                title={x.title}
                meta={x.date ? shortDay(x.date) : undefined}
                status={{ tone: x.status === "read" ? "done" : "neutral", text: x.status === "read" ? "Read" : "Uploaded" }}
              />
            ))}
          </ExhibitList>
        </>
      )}
    </aside>
  );
}
