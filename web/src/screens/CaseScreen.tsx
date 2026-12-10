/** A case: its cover with the hearing day, the binder tabs (Evidence, Timeline, Rehearse), and Case settings. */
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { Settings } from "lucide-react";
import type { CaseRes } from "../../../api/contract";
import { loadGuest } from "../api/client";
import { useCase } from "../api/useCase";
import { Button, ButtonLink, IconButton } from "../components/Button";
import { CalendarRibbon } from "../components/CalendarRibbon";
import { CaseData } from "../components/CaseData";
import { type AnswerMode, MicSetup, RoundBrief, savedMode } from "../components/BeforeRound";
import { CaseHeader, ExhibitItem, ExhibitList, exhibitLook } from "../components/casebits";
import { EvidencePanel } from "../components/EvidencePanel";
import { AppBar, Masthead, TabPanel, Tabs } from "../components/frame";
import { Loading, Notice, StatusChip } from "../components/notices";
import { Sheet } from "../components/overlays";
import { Timeline } from "../components/Timeline";
import { useWide } from "../components/useWide";
import { byDay, mediumDay, shortDay, todayInToronto } from "../lib/dates";
import { markMove } from "../lib/nav";
import { canSpeak, unlockSpeech } from "../voice/voice";

export type CaseTab = "evidence" | "timeline" | "practice";

/** Opened without a tab, a case shows the part that needs attention. */
function attentionTab(c: CaseRes, isSample: boolean): CaseTab {
  if (!isSample && c.exhibits.length === 0) return "evidence";
  if (c.timeline.length === 0 || c.timeline.some((e) => !e.approved)) return "timeline";
  return "practice";
}

export function CaseScreen(props: { tab?: CaseTab }) {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { state, reload, replace } = useCase(id);
  const [settings, setSettings] = useState(false);
  // The Evidence tab counts what its panel counts, files on their way included
  const [evidenceCount, setEvidenceCount] = useState<number | null>(null);
  const wide = useWide();
  const isSample = loadGuest()?.sampleCaseId === id;
  const back = isSample ? { label: "Back to the start", to: "/" } : { label: "Back to my cases", to: "/cases" };

  if (state.status !== "ready") {
    return (
      <div className="case">
        <AppBar back={back} />
        <div className="page">
          {state.status === "loading" ? (
            <>
              <Loading>Loading your case</Loading>
              {/* The shape of what's coming, so the page doesn't jump when it arrives */}
              <div className="case-skeleton" aria-hidden="true">
                <span className="sb-skel" style={{ width: "60%" }} />
                <span className="sb-skel" />
                <span className="sb-skel" style={{ width: "85%" }} />
                <div className="case-skeleton__docs">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="case-skeleton__doc">
                      <span className="case-skeleton__sheet" />
                      <span className="sb-skel" style={{ width: "80%" }} />
                      <span className="sb-skel" style={{ width: "50%" }} />
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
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
          )}
        </div>
      </div>
    );
  }

  const c = state.data;
  const tab = props.tab ?? attentionTab(c, isSample);
  const exhibits = [...c.exhibits].sort((a, b) => a.number - b.number);
  const open = (next: CaseTab, state?: unknown) => navigate(`/cases/${c.id}/${next}`, { replace: true, state });

  return (
    <div className="case">
      <Masthead
        bar={
          <AppBar
            back={back}
            actions={
              !isSample && (
                <IconButton label="Case settings" icon={<Settings className="sb-icon" />} aria-haspopup="dialog" onClick={() => setSettings(true)} />
              )
            }
          />
        }
        tabs={
          <Tabs
            label="Case sections"
            tabs={[
              { id: "evidence", label: "Evidence", count: evidenceCount ?? exhibits.length },
              { id: "timeline", label: "Timeline" },
              { id: "practice", label: "Rehearse" },
            ]}
            current={tab}
            onChange={(next) => open(next)}
          />
        }
      >
        <CaseHeader
          kind={isSample ? "Sample case. The people and places are made up." : "LTB Form T6, repairs"}
          title={c.title}
          hearingDate={c.hearingDate}
          today={todayInToronto()}
        />
      </Masthead>

      <TabPanel id={tab}>
        {tab === "evidence" &&
          (wide ? (
            // On a laptop the binder lies open: your exhibits on the left page, your timeline on the right.
            <div className="evidence-spread">
              <section className="evidence-spread__page" aria-labelledby="evidence-exhibits-title">
                <h2 id="evidence-exhibits-title">Your exhibits</h2>
                <EvidencePanel data={c} reload={reload} isSample={isSample} onCount={setEvidenceCount} />
              </section>
              <TimelinePage c={c} />
              <span className="sb-rings" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </div>
          ) : (
            <EvidencePanel data={c} reload={reload} isSample={isSample} onCount={setEvidenceCount} />
          ))}
        {tab === "timeline" && (
          <div className="case-timeline">
            <Timeline
              caseId={c.id}
              hearingDate={c.hearingDate}
              events={c.timeline}
              exhibits={exhibits}
              onSaved={(timeline) => replace((data) => ({ ...data, timeline }))}
              onApproved={() => open("practice", { checked: true })}
            />
            {/* On a laptop, the exhibits sit beside the timeline, to check each exhibit number against its file. */}
            {wide && exhibits.length > 0 && (
              <aside className="case-timeline__exhibits" aria-labelledby="case-exhibits-title">
                <h2 id="case-exhibits-title">Your exhibits</h2>
                <ExhibitList label="Your exhibits">
                  {exhibits.map((x) => (
                    <ExhibitItem
                      key={x.id}
                      number={x.number}
                      {...exhibitLook(x)}
                      title={x.title}
                      meta={x.date ? shortDay(x.date) : undefined}
                      status={{ tone: x.status === "read" ? "done" : "neutral", text: x.status === "read" ? "Read" : "Uploaded" }}
                    />
                  ))}
                </ExhibitList>
              </aside>
            )}
          </div>
        )}
        {tab === "practice" && <PracticePanel c={c} isSample={isSample} />}
      </TabPanel>

      {!isSample && (
        <Sheet title="Case settings" open={settings} onClose={() => setSettings(false)}>
          <CaseData data={c} onChange={(update) => replace((data) => ({ ...data, ...update }))} />
        </Sheet>
      )}
    </div>
  );
}

/**
 * A laptop's right page on the evidence tab: the calendar ribbon over the events, each with its
 * exhibit's sticker. Events still to check say so; the ribbon shows only the checked ones.
 */
function TimelinePage(props: { c: CaseRes }) {
  const events = byDay(props.c.timeline);
  const reading = props.c.exhibits.some((x) => x.status === "uploaded");
  return (
    <section className="evidence-spread__page" aria-labelledby="evidence-timeline-title">
      <h2 id="evidence-timeline-title">Your timeline</h2>
      {events.length > 0 && (
        <>
          {events.some((e) => e.approved) && <CalendarRibbon events={events} hearingDate={props.c.hearingDate} />}
          <ol className="sb-events">
            {events.map((e) => (
              <li key={e.id}>
                <time dateTime={e.date}>{mediumDay(e.date)}</time>
                <div>
                  <p>{e.what}</p>
                  {!e.approved && <StatusChip>To check</StatusChip>}
                </div>
                {e.exhibitNumber !== undefined && <span className="exhibit-tab">Exhibit {e.exhibitNumber}</span>}
              </li>
            ))}
          </ol>
        </>
      )}
      {/* While files are still being read, or before any are, the drawing says what's coming */}
      {(events.length === 0 || reading) && (
        <div className="evidence-spread__fills">
          <img src="/art/empty/timeline.svg" alt="" width={320} height={200} decoding="async" />
          <p className="evidence-spread__empty">Your timeline fills in as your files are read.</p>
        </div>
      )}
    </section>
  );
}

/** The Rehearse tab: the brief and Start round N, the rounds so far, and the hearing pack. */
function PracticePanel(props: { c: CaseRes; isSample: boolean }) {
  const { c, isSample } = props;
  const navigate = useNavigate();
  const checked = (useLocation().state as { checked?: boolean } | null)?.checked === true;
  const statusRef = useRef<HTMLElement>(null);
  const [micSetup, setMicSetup] = useState(false);
  const canPractice = c.timeline.some((e) => e.approved);
  const rounds = [...c.rounds].sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  // Arriving from Looks right: say so, where focus lands.
  useEffect(() => {
    if (checked) statusRef.current?.focus();
  }, [checked]);

  function go(mode: AnswerMode) {
    setMicSetup(false);
    markMove("forward");
    navigate(`/cases/${c.id}/rehearse`, { state: { mode }, viewTransition: true });
  }

  /** iPhone reads replies aloud only after a tap, so the tap that starts the round unlocks it. */
  function start() {
    if (canSpeak()) unlockSpeech();
    const mode = savedMode();
    if (mode) go(mode);
    else setMicSetup(true);
  }

  return (
    <div className="practice">
      {checked && (
        <Notice kind="done" className="practice__status" focusable ref={statusRef}>
          <p>Timeline saved. You can start practising.</p>
        </Notice>
      )}
      {canPractice ? (
        <RoundBrief round={rounds.length + 1} isGuest={isSample} compact={rounds.length > 0} onStart={start} onType={() => go("typed")} />
      ) : (
        <section aria-labelledby="practice-title">
          <h2 id="practice-title">Practice</h2>
          <p>
            Check your timeline first, then you can practise. <Link to={`/cases/${c.id}/timeline`}>Go to your timeline</Link>
          </p>
        </section>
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
      <section aria-labelledby="pack-title">
        <h2 id="pack-title">Hearing pack</h2>
        <p>Your timeline, exhibit list and notes on one page, to print or keep on your phone.</p>
        <ButtonLink variant="secondary" to={`/cases/${c.id}/pack`}>
          See your hearing pack
        </ButtonLink>
      </section>
      {isSample && <p className="practice__note">The sample case and your practice answers are deleted after 24 hours.</p>}
      <MicSetup key={String(micSetup)} open={micSetup} onClose={() => setMicSetup(false)} onDone={go} />
    </div>
  );
}
