/** My cases: the signed-in person's cases on a cover, each with its hearing day, and Start a new case. */
import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { CalendarDays, Lock, Plus } from "lucide-react";
import type { CaseListRes } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api } from "../api/client";
import { Button, ButtonLink } from "../components/Button";
import { CaseList, CaseRow } from "../components/casebits";
import { ActionBar, AppBar, Masthead } from "../components/frame";
import { AccountLinks, Brand } from "../components/Layout";
import { EmptyState, Loading, Notice } from "../components/notices";
import { DELETE_EXTENSION, DELETE_RULE } from "../copy";
import { daysBetween, todayInToronto } from "../lib/dates";

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: CaseListRes };
type Item = CaseListRes["cases"][number];

/** Cases with a hearing come first, soonest first; the rest keep their order. */
function bySoonestHearing(cases: readonly Item[]): Item[] {
  return [...cases].sort((a, b) => (a.hearingDate ?? "9999").localeCompare(b.hearingDate ?? "9999"));
}

/** One line on the cover about the next hearing, as a fact. */
function nextHearingLine(cases: readonly Item[], today: string): string | null {
  const next = cases
    .map((c) => c.hearingDate)
    .filter((d): d is string => !!d && daysBetween(today, d) >= 0)
    .sort()[0];
  if (!next) return null;
  const n = daysBetween(today, next);
  if (n === 0) return "Your hearing is today.";
  if (n === 1) return "Your hearing is tomorrow.";
  return `Your next hearing is in ${n} days.`;
}

export function MyCases() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const deleted = (useLocation().state as { deleted?: string } | null)?.deleted;
  const today = todayInToronto();

  useEffect(() => {
    const controller = new AbortController();
    api("GET /cases", { signal: controller.signal })
      .then((data) => setState({ status: "ready", data }))
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setState({
            status: "error",
            message: e instanceof ApiRequestError ? e.message : MESSAGES.server,
          });
      });
    return () => controller.abort();
  }, [attempt]);

  const cases = state.status === "ready" ? bySoonestHearing(state.data.cases) : [];
  const lead = state.status === "ready" ? nextHearingLine(cases, today) : null;

  return (
    <div className="my-cases">
      <Masthead deep={cases.length > 0} bar={<AppBar brand={<Brand />} actions={<AccountLinks />} />}>
        <h1 className="sb-masthead__title">My cases</h1>
        {lead && <p className="sb-masthead__lead">{lead}</p>}
      </Masthead>

      <div className={cases.length > 0 ? "page page--under" : "page"}>
        {deleted && (
          <Notice kind="done" className="my-cases__deleted">
            <p>"{deleted}" was deleted, with its files, timeline and practice rounds.</p>
          </Notice>
        )}
        {state.status === "loading" && <Loading>Loading your cases</Loading>}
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
          (cases.length === 0 ? (
            <EmptyState icon={<CalendarDays className="sb-icon" />} title="No cases yet">
              <p>Start one when you're ready.</p>
            </EmptyState>
          ) : (
            <div className="sb-lift">
              <CaseList>
                {cases.map((c) => (
                  <CaseRow
                    key={c.id}
                    to={`/cases/${c.id}`}
                    title={c.title}
                    hearingDate={c.hearingDate}
                    today={today}
                    rounds={c.roundCount}
                    lastClarity={c.lastClarity}
                  />
                ))}
              </CaseList>
            </div>
          ))}
        <p className="page-note">
          <Lock className="sb-icon" />
          <span>
            {DELETE_RULE} {DELETE_EXTENSION}
          </span>
        </p>
      </div>

      <ActionBar>
        <ButtonLink size="lg" full icon={<Plus className="sb-icon" />} to="/cases/new" viewTransition>
          Start a new case
        </ButtonLink>
      </ActionBar>
    </div>
  );
}
