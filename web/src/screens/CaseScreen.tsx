/** A case: its timeline, evidence, practice rounds, hearing pack and data. */
import { Link, useParams } from "react-router";
import { loadGuest } from "../api/client";
import { useCase } from "../api/useCase";
import { CaseData } from "../components/CaseData";
import { Timeline } from "../components/Timeline";
import { formatDay } from "../lib/dates";
import { Button, ButtonLink } from "../components/Button";
import { Notice } from "../components/notices";

export function CaseScreen() {
  const { id = "" } = useParams();
  const { state, reload, replace } = useCase(id);

  if (state.status === "loading") {
    return (
      <p className="loading" aria-busy="true">
        Loading your case
      </p>
    );
  }

  if (state.status === "error") {
    return (
      <Notice
        kind="error"
        title="Your case didn't load"
        actions={
          <Button variant="secondary" onClick={reload}>
            Try again
          </Button>
        }
      >
        <p>{state.message}</p>
      </Notice>
    );
  }

  const c = state.data;
  const isSample = loadGuest()?.sampleCaseId === c.id;
  const exhibits = [...c.exhibits].sort((a, b) => a.number - b.number);
  const canPractice = c.timeline.some((e) => e.approved);
  const rounds = [...c.rounds].sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  return (
    <div className="case">
      <header className="case__header">
        {isSample && <p className="case__tag">Sample case. The people and places are made up.</p>}
        <h1>{c.title}</h1>
        {c.hearingDate && (
          <p className="case__meta">
            Hearing on <time dateTime={c.hearingDate}>{formatDay(c.hearingDate)}</time>
          </p>
        )}
      </header>

      <section className="case__section" aria-labelledby="timeline-title">
        <h2 id="timeline-title">Timeline</h2>
        <Timeline
          caseId={c.id}
          events={c.timeline}
          exhibits={exhibits}
          onSaved={(timeline) => replace((data) => ({ ...data, timeline }))}
        />
      </section>

      <section className="case__section" aria-labelledby="evidence-title">
        <h2 id="evidence-title">Evidence</h2>
        {exhibits.length === 0 ? (
          <p>No evidence yet.</p>
        ) : (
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
        )}
        {!isSample && (
          <ButtonLink variant="secondary" to={`/cases/${c.id}/evidence`}>
            Add evidence
          </ButtonLink>
        )}
      </section>

      <section className="case__section" aria-labelledby="practice-title">
        <h2 id="practice-title">Practice</h2>
        {canPractice ? (
          <ButtonLink to={`/cases/${c.id}/rehearse`}>Start a practice round</ButtonLink>
        ) : (
          <p>Check your timeline first, then you can practice.</p>
        )}
        {rounds.length > 0 && (
          <ol className="round-list" aria-label="Your practice rounds">
            {rounds.map((r, i) => (
              <li key={r.id} className="round-list__item">
                <span>Round {i + 1}</span>
                {r.clarity != null ? (
                  <Link to={`/cases/${c.id}/rounds/${r.id}`} aria-label={`Round ${i + 1}: Clarity ${r.clarity}. See the score`}>
                    Clarity {r.clarity}
                  </Link>
                ) : (
                  <span className="round-list__none">Not scored</span>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="case__section" aria-labelledby="pack-title">
        <h2 id="pack-title">Hearing pack</h2>
        <p>Your timeline, exhibit list and notes on one page, to print or keep on your phone.</p>
        <ButtonLink variant="secondary" to={`/cases/${c.id}/pack`}>
          See your hearing pack
        </ButtonLink>
      </section>

      {isSample ? (
        <p className="case__tag case__section">The sample case and your practice answers are deleted after 24 hours.</p>
      ) : (
        <CaseData data={c} onChange={(update) => replace((data) => ({ ...data, ...update }))} />
      )}
    </div>
  );
}
