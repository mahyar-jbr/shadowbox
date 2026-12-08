/** My cases: the signed-in user's cases, and Start a new case. */
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import type { CaseListRes } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api } from "../api/client";
import { formatDay, todayInToronto } from "../lib/dates";
import { Button, ButtonLink } from "../components/Button";
import { Notice } from "../components/notices";

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: CaseListRes };

export function MyCases() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const deleted = (useLocation().state as { deleted?: string } | null)?.deleted;

  useEffect(() => {
    const controller = new AbortController();
    api("GET /cases", { signal: controller.signal })
      .then((data) => setState({ status: "ready", data }))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setState({ status: "error", message: e instanceof ApiRequestError ? e.message : MESSAGES.server });
      });
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className="my-cases">
      <h1>My cases</h1>
      {deleted && (
        <p className="my-cases__deleted" role="status">
          "{deleted}" was deleted, with its files, timeline and practice rounds.
        </p>
      )}
      <ButtonLink to="/cases/new">Start a new case</ButtonLink>

      {state.status === "loading" && <p className="loading">Loading your cases</p>}
      {state.status === "error" && (
        <Notice
          kind="error"
          title="Your cases didn't load"
          actions={
            <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          }
        >
          <p>{state.message}</p>
        </Notice>
      )}
      {state.status === "ready" &&
        (state.data.cases.length === 0 ? (
          <p className="my-cases__empty">No cases yet. Start one when you're ready.</p>
        ) : (
          <ul className="case-list">
            {state.data.cases.map((c) => (
              <li key={c.id} className="case-list__item">
                <Link className="case-list__title" to={`/cases/${c.id}`}>
                  {c.title}
                </Link>
                {c.hearingDate && (
                  <span className="case-list__meta">
                    Hearing on <time dateTime={c.hearingDate}>{formatDay(c.hearingDate)}</time>
                  </span>
                )}
                <span className="case-list__meta">
                  {c.roundCount === 1 ? "1 practice round" : `${c.roundCount} practice rounds`}
                </span>
                <span className="case-list__meta">Deleted on {formatDay(todayInToronto(new Date(c.deleteAfter)))}</span>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
