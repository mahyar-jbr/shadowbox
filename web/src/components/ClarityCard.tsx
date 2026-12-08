/** The Clarity score card. It shows delivery only, never case strength. */
import { useId } from "react";
import type { ScoreRes } from "../../../api/contract";
import { CLARITY_CHECKS as CHECKS } from "../lib/hearing";
import { Marked } from "./round";

/** Five cells of five points each: the number, drawn. Decorative; the points are said in words. */
function Meter(props: { value: number; max: number }) {
  const value = Math.max(0, Math.min(props.max, props.value));
  const per = props.max / 5;
  return (
    <span className="sb-meter" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="sb-meter__cell">
          <span className="sb-meter__fill" style={{ width: `${Math.max(0, Math.min(1, (value - i * per) / per)) * 100}%`, ["--sb-c" as string]: i }} />
        </span>
      ))}
    </span>
  );
}

/** Where this round lands on 0 to 100, and a hollow mark where the last round landed. No grade, no color. */
function Ruler(props: { value: number; previous: number | null; round: number }) {
  const v = Math.max(0, Math.min(100, Math.round(props.value)));
  const p = props.previous === null ? null : Math.max(0, Math.min(100, Math.round(props.previous)));
  const label = `${v} out of 100${p !== null ? `, ${v >= p ? `up ${v - p}` : `down ${p - v}`} from round ${props.round - 1}` : ""}`;
  const ticks = [];
  for (let x = 0; x <= 100; x += 2) {
    const major = x % 10 === 0;
    const cls = ["sb-ruler__tick", major && "sb-ruler__tick--major", x <= v && "sb-ruler__tick--on"].filter(Boolean).join(" ");
    ticks.push(<line key={x} x1={x} x2={x} y1={major ? 0 : 5} y2={12} className={cls} />);
  }
  return (
    <div className="sb-ruler" role="img" aria-label={label}>
      <div className="sb-ruler__track">
        <svg className="sb-ruler__ticks" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          {ticks}
        </svg>
        {p !== null && p !== v && (
          <span className="sb-ruler__ghost" style={{ left: `${p}%` }}>
            <span className="sb-ruler__ghost-label">{`Round ${props.round - 1}`}</span>
          </span>
        )}
        <span className="sb-ruler__mark" style={{ left: `${v}%` }} />
      </div>
      <div className="sb-ruler__scale" aria-hidden="true">
        {[0, 25, 50, 75, 100].map((n) => (
          <span key={n} style={{ left: `${n}%` }}>
            {n}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The score card. Delivery only: never strength, odds, readiness or an outcome. The caption
 * always shows. The notes for next time are the scorer's highlights, quoting the person's own words.
 */
export function ClarityCard(props: {
  score: ScoreRes;
  /** This round's number, for the ruler and "For round N". */
  round?: number;
  /** The last round's Clarity, drawn as a hollow mark on the ruler. */
  previous?: number | null;
  /** Round 1's Clarity, when this is a later round. */
  firstRound?: number | null;
  /** Play the arrival once, when the round has just ended. */
  reveal?: boolean;
}) {
  const { score, firstRound } = props;
  const titleId = useId();
  const round = props.round ?? 1;
  return (
    <section className={props.reveal ? "sb-clarity sb-clarity--reveal" : "sb-clarity"} aria-labelledby={titleId}>
      <div className="sb-clarity__head">
        <h2 id={titleId} className="sb-clarity__title">
          Clarity
        </h2>
        {props.round !== undefined && <p className="sb-clarity__round">{`Round ${props.round}`}</p>}
      </div>
      <div className="sb-clarity__score">
        <p className="sb-clarity__figure">
          <span className="sb-clarity__num">{score.clarity}</span>
          <span className="sb-clarity__of"> out of 100</span>
        </p>
        <p className="sb-clarity__caption">{score.caption}</p>
        <Ruler value={score.clarity} previous={props.previous ?? null} round={round} />
        {firstRound != null && (
          <p className="sb-clarity__trend">
            Round 1: {firstRound}. This round: {score.clarity}.
          </p>
        )}
      </div>
      <ul className="sb-clarity__checks">
        {CHECKS.map((c, i) => (
          <li key={c.key} className="sb-crow" style={{ ["--sb-i" as string]: i }}>
            <div className="sb-crow__head">
              <span className="sb-crow__name">
                {c.name}
                <span className="sb-crow__what">{c.what}</span>
              </span>
              <span className="sb-crow__pts">
                <strong>{Math.round(score.checks[c.key])}</strong> of 25
              </span>
            </div>
            <Meter value={score.checks[c.key]} max={25} />
          </li>
        ))}
      </ul>
      {score.highlights.length > 0 && (
        <div className="sb-clarity__quotes">
          <h3 className="sb-clarity__quotes-title">{props.round !== undefined ? `For round ${round + 1}` : "For your next round"}</h3>
          {score.highlights.slice(0, 3).map((h, i) => (
            // Two notes can quote the same answer, so the position is the key.
            <figure key={i} className="sb-quote">
              <blockquote>
                “<Marked text={h.quote} />”
              </blockquote>
              <figcaption>{h.note}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </section>
  );
}
