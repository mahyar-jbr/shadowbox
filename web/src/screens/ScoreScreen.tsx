/** A past round's Clarity score, reopened from the case page. */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import type { ScoreRes } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api } from "../api/client";
import { useCase } from "../api/useCase";
import { ClarityCard } from "../components/ClarityCard";
import { Button } from "../components/Button";
import { Notice } from "../components/notices";

/** A past round's score. POST /score returns the saved score, so this never scores twice. */
export function ScoreScreen() {
  const { id: caseId = "", roundId = "" } = useParams();
  const { state: caseState } = useCase(caseId);
  const [score, setScore] = useState<{ status: "loading" } | { status: "ready"; data: ScoreRes } | { status: "error"; message: string }>({
    status: "loading",
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    api("POST /score", { body: { roundId } })
      .then((data) => live && setScore({ status: "ready", data }))
      .catch((e: unknown) => live && setScore({ status: "error", message: e instanceof ApiRequestError ? e.message : MESSAGES.server }));
    return () => {
      live = false;
    };
  }, [roundId, attempt]);

  let firstRound: number | null = null;
  if (caseState.status === "ready") {
    const scored = caseState.data.rounds.filter((r) => r.clarity != null).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    if (scored.length >= 2 && scored[0]!.id !== roundId) firstRound = scored[0]!.clarity ?? null;
  }

  return (
    <div>
      <p className="rehearsal__back">
        <Link to={`/cases/${caseId}`}>Back to your case</Link>
      </p>
      <h1>Your practice round</h1>
      {score.status === "loading" && <p className="loading">Loading your score</p>}
      {score.status === "error" && (
        <Notice
          kind="error"
          title="Your score didn't load"
          actions={
            <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          }
        >
          <p>{score.message}</p>
        </Notice>
      )}
      {score.status === "ready" && <ClarityCard score={score.data} firstRound={firstRound} />}
    </div>
  );
}
