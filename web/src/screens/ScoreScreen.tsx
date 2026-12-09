/**
 * Between rounds: how clearly the person spoke, the four checks, the scorer's notes for next time,
 * the rounds so far, the two tester questions, and Start round N+1 or Get the hearing pack. On a
 * laptop the binder lies open: the Clarity card and your rounds on the left page, the rest on the
 * right.
 */
import { useEffect, useId, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { Download, Mic } from "lucide-react";
import type { Phase, ScoreRes } from "../../../api/contract";
import { GUEST_NOTE } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api, loadGuest } from "../api/client";
import { useCase } from "../api/useCase";
import { savedMode } from "../components/BeforeRound";
import { Button, ButtonLink } from "../components/Button";
import { ClarityCard, ClarityChecks, ClarityNotes } from "../components/ClarityCard";
import { ActionBar, AppBar, Masthead } from "../components/frame";
import { Loading, Notice } from "../components/notices";
import { Survey } from "../components/Survey";
import { useWide } from "../components/useWide";
import { shortDay, todayInToronto } from "../lib/dates";
import { PHASES } from "../lib/hearing";
import { markMove } from "../lib/nav";
import { canSpeak, unlockSpeech } from "../voice/voice";

/** POST /score returns the saved score, so opening this again never scores twice. */
export function ScoreScreen() {
  const { id: caseId = "", roundId = "" } = useParams();
  const navigate = useNavigate();
  const ended = (useLocation().state as { endedAt?: Phase; fresh?: boolean } | null) ?? {};
  const { state: caseState, reload: reloadCase } = useCase(caseId);
  const isGuest = loadGuest()?.sampleCaseId === caseId;
  const [score, setScore] = useState<{ status: "loading" } | { status: "ready"; data: ScoreRes } | { status: "error"; message: string }>({
    status: "loading",
  });
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef<{ roundId: string; score: Promise<ScoreRes> } | null>(null);
  const wide = useWide();
  const titleId = useId();

  useEffect(() => {
    let live = true;
    const request = inFlight.current?.roundId === roundId ? inFlight.current : {
      roundId, score: api("POST /score", { body: { roundId } }),
    };
    inFlight.current = request;
    request.score
      .then((data) => {
        if (!live) return;
        setScore({ status: "ready", data });
        reloadCase(); // so this round's score counts in the comparison and the list
      })
      .catch((e: unknown) => live && setScore({ status: "error", message: e instanceof ApiRequestError ? e.message : MESSAGES.server }))
      .finally(() => { if (inFlight.current === request) inFlight.current = null; });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reloadCase changes with every load
  }, [roundId, attempt]);

  const rounds = caseState.status === "ready" ? [...caseState.data.rounds].sort((a, b) => a.startedAt.localeCompare(b.startedAt)) : [];
  const index = rounds.findIndex((r) => r.id === roundId);
  const round = index >= 0 ? index + 1 : rounds.length + 1;
  const scored = rounds.filter((r) => r.clarity != null);
  const first = scored[0];
  const firstRound = scored.length >= 2 && first && first.id !== roundId ? (first.clarity ?? null) : null;
  const previous = index > 0 ? (rounds[index - 1]?.clarity ?? null) : null;
  const notReached = ended.endedAt ? PHASES.slice(PHASES.findIndex((p) => p.id === ended.endedAt) + 1) : [];

  function nextRound() {
    if (canSpeak()) unlockSpeech(); // iPhone reads replies aloud only after a tap
    markMove("forward");
    navigate(`/cases/${caseId}/rehearse`, { state: { mode: savedMode() ?? "voice" }, viewTransition: true });
  }

  const ready = score.status === "ready" ? score.data : null;
  const reveal = ended.fresh === true;

  const roundList = rounds.length > 0 && (
    <section className="sb-rounds" aria-labelledby="rounds-title">
      <h2 id="rounds-title" className="sb-rounds__title">
        Your rounds
      </h2>
      <ol className="sb-rounds__list">
        {rounds.map((r, i) => {
          const current = r.id === roundId;
          return (
            <li key={r.id} className={current ? "sb-round sb-round--current" : "sb-round"} aria-current={current ? "true" : undefined}>
              <span className="sb-round__name">{`Round ${i + 1}`}</span>
              <span className="sb-round__date">{shortDay(todayInToronto(new Date(r.startedAt)))}</span>
              <span className="sb-round__score">{r.clarity != null ? r.clarity : "–"}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );

  const actions = (
    <>
      <Button size="lg" full={!wide} icon={<Mic className="sb-icon" />} onClick={nextRound}>
        {`Start round ${rounds.length + (index >= 0 ? 1 : 2)}`}
      </Button>
      <ButtonLink variant="secondary" full={!wide} icon={<Download className="sb-icon" />} to={`/cases/${caseId}/pack`} viewTransition>
        Get the hearing pack
      </ButtonLink>
    </>
  );

  return (
    <div className="between">
      <Masthead
        deep
        bar={
          <AppBar
            back={{ label: "Back to the case", to: `/cases/${caseId}/practice` }}
            title={`Round ${round}`}
            subtitle={caseState.status === "ready" ? caseState.data.title : undefined}
          />
        }
      >
        <h1 className="sb-masthead__title">Between rounds</h1>
      </Masthead>

      <div className="page page--under">
        {/* A sheet from the binder: on a laptop, its left page */}
        <div className="sb-lift between__sheet">
          {score.status === "loading" && (
            <Loading className="between__loading">Checking how clearly you spoke</Loading>
          )}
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
          {ready && <ClarityCard score={ready} titleId={titleId} round={round} previous={previous} firstRound={firstRound} reveal={reveal} />}
          {wide && roundList}
          {wide && (
            <span className="sb-rings between__rings" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
        </div>

        {/* On a laptop this is the right page; on a phone it adds no box. */}
        <div className="between__side">
          {ready && <ClarityChecks score={ready} titleId={titleId} reveal={reveal} />}
          {ready && <ClarityNotes score={ready} round={round} />}
          {notReached.length > 0 && <p className="between__note">Not reached this round: {notReached.map((p) => p.label).join(", ")}.</p>}
          {!wide && roundList}
          {ready && <Survey metricsId={ready.metricsId} />}
          {wide && <div className="between__actions">{actions}</div>}
          {isGuest && <p className="between__guest">{GUEST_NOTE}</p>}
        </div>
      </div>

      {!wide && <ActionBar>{actions}</ActionBar>}
    </div>
  );
}
