/** The Clarity score card. It shows delivery only, never case strength. */
import type { ClarityChecks, ScoreRes } from "../../../api/contract";

const CHECKS: { key: keyof ClarityChecks; name: string; what: string }[] = [
  { key: "dates", name: "Dates", what: "Said real dates" },
  { key: "exhibits", name: "Exhibits", what: "Named evidence by its number" },
  { key: "answers", name: "Answers", what: "Answered the question asked" },
  { key: "time", name: "Time", what: "Kept to time" },
];

/**
 * The score card. Delivery only: never strength, odds, readiness or an outcome.
 * The caption comes from the server and is the same on every card.
 */
export function ClarityCard(props: { score: ScoreRes; firstRound?: number | null }) {
  const { score, firstRound } = props;
  return (
    <section className="clarity" aria-labelledby="clarity-title">
      <h2 id="clarity-title" className="clarity__title">
        Clarity
      </h2>
      <p className="clarity__score">
        <span className="clarity__number">{score.clarity}</span>
        <span className="clarity__out"> out of 100</span>
      </p>
      <p className="clarity__caption">{score.caption}</p>
      {firstRound != null && (
        <p className="clarity__history">
          Round 1: {firstRound}. This round: {score.clarity}.
        </p>
      )}

      <dl className="clarity__checks">
        {CHECKS.map((c) => (
          <div key={c.key} className="clarity__check">
            <dt>
              <span className="clarity__check-name">{c.name}</span>
              <span className="clarity__check-what">{c.what}</span>
            </dt>
            <dd>
              <span className="clarity__check-value">{score.checks[c.key]} of 25</span>
              <span className="clarity__bar" aria-hidden="true">
                <span style={{ width: `${(score.checks[c.key] / 25) * 100}%` }} />
              </span>
            </dd>
          </div>
        ))}
      </dl>

      {score.highlights.length > 0 && (
        <>
          <h3 className="clarity__subtitle">From your answers</h3>
          <ul className="clarity__highlights">
            {score.highlights.slice(0, 3).map((h, i) => (
              // Two notes can quote the same answer, so the position is the key.
              <li key={i}>
                <blockquote className="clarity__quote">"{h.quote}"</blockquote>
                <p className="clarity__note">{h.note}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
