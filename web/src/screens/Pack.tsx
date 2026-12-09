/** The hearing pack: a printable preview, the PDF, and the user's notes. */
import { useState, type SubmitEvent } from "react";
import { Link, useParams } from "react-router";
import { HEARING_DAY_CHECKLIST, HEARING_DAY_TITLE } from "../../../api/checklist";
import type { PackRes } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api, loadGuest } from "../api/client";
import { useCase } from "../api/useCase";
import { FOOTER_NOTE, LEGAL_HELP } from "../copy";
import { byDay, formatDay, mediumDay } from "../lib/dates";
import { Download, Printer } from "lucide-react";
import { Button } from "../components/Button";
import { Stub } from "../components/casebits";
import { ActionBar, AppBar, Masthead } from "../components/frame";
import { TextField } from "../components/fields";
import { Loading, Notice } from "../components/notices";

const MAX_NOTES = 2000;

/** The hearing pack: a preview built from the case, notes, and a PDF from the API. */
export function Pack() {
  const { id: caseId = "" } = useParams();
  const { state, reload, replace } = useCase(caseId);
  const isSample = loadGuest()?.sampleCaseId === caseId;
  const [notes, setNotes] = useState<string | null>(null);
  const [notesState, setNotesState] = useState<"idle" | "saving" | "saved">("idle");
  const [notesError, setNotesError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ status: "idle" | "making" } | { status: "ready"; data: PackRes } | { status: "error"; message: string }>(
    {
      status: "idle",
    },
  );

  if (state.status === "loading") return <Loading>Loading your case</Loading>;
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
  const events = byDay(c.timeline.filter((e) => e.approved));
  const exhibits = [...c.exhibits].sort((a, b) => a.number - b.number);
  const draft = notes ?? c.notes ?? "";
  async function saveNotes(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setNotesState("saving");
    setNotesError(null);
    try {
      const updated = await api("PATCH /cases/:id", { params: { id: c.id }, body: { notes: draft.trim() } });
      replace((data) => ({ ...data, notes: updated.notes ?? "" }));
      setNotes(null);
      setNotesState("saved");
    } catch (err) {
      setNotesError(err instanceof ApiRequestError ? err.message : MESSAGES.server);
      setNotesState("idle");
    }
  }

  async function makePdf() {
    setPdf({ status: "making" });
    try {
      setPdf({ status: "ready", data: await api("GET /pack/:caseId", { params: { caseId: c.id } }) });
    } catch (err) {
      setPdf({ status: "error", message: err instanceof ApiRequestError ? err.message : MESSAGES.server });
    }
  }

  const facts = [
    c.hearingDate && { term: "Hearing", value: formatDay(c.hearingDate) },
    c.type === "LTB_T6" && { term: "Application", value: "LTB Form T6, repairs" },
    c.details.tenantName && { term: "Tenant", value: c.details.tenantName },
    c.details.landlordName && { term: "Landlord", value: c.details.landlordName },
    c.details.unitAddress && { term: "Address", value: c.details.unitAddress },
    c.details.fileNumber && { term: "File number", value: c.details.fileNumber },
  ].filter((f): f is { term: string; value: string } => !!f);

  return (
    <div className="pack">
      <Masthead
        bar={<AppBar back={{ label: "Back to the case", to: `/cases/${c.id}/practice` }} title="Hearing pack" subtitle={c.title} />}
      >
        <h1 className="sb-masthead__title">Hearing pack</h1>
        <p className="sb-masthead__lead">Your timeline, your exhibit list and your notes on one page, to have with you on the day.</p>
      </Masthead>

      <div className="page">
        {pdf.status === "ready" && (
          <p role="status">
            Your PDF is ready.{" "}
            <a href={pdf.data.url} target="_blank" rel="noreferrer" download="hearing-pack.pdf">
              Open the PDF
            </a>
            . The link works for 5 minutes.
          </p>
        )}
        {pdf.status === "error" && (
          <Notice kind="error" title="The PDF wasn't made">
            <p>{pdf.message}</p>
          </Notice>
        )}

        <article className="pack__page" aria-label="Pack preview">
          <header className="pack__band">
            <div>
              <p className="pack__brand">Shadowbox hearing pack</p>
              <h2 className="pack__title">{c.title}</h2>
            </div>
            {c.hearingDate && <Stub date={c.hearingDate} />}
          </header>

          <div className="pack__body">
            {facts.length > 0 && (
              <dl className="pack__facts">
                {facts.map((f) => (
                  <div key={f.term}>
                    <dt>{f.term}</dt>
                    <dd>{f.value}</dd>
                  </div>
                ))}
              </dl>
            )}

            <section aria-labelledby="pack-timeline">
              <h3 id="pack-timeline">Your timeline</h3>
              {events.length === 0 ? (
                <p>
                  No checked events yet. <Link to={`/cases/${c.id}/timeline`}>Check your timeline</Link> and they'll show here.
                </p>
              ) : (
                <table className="pack__table">
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">What happened</th>
                      <th scope="col">Exhibit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((e) => (
                      <tr key={e.id}>
                        <td className="pack__date">
                          <time dateTime={e.date}>{mediumDay(e.date)}</time>
                        </td>
                        <td>{e.what}</td>
                        <td>{e.exhibitNumber !== undefined ? <span className="exhibit-tab">Exhibit {e.exhibitNumber}</span> : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section aria-labelledby="pack-exhibits">
              <h3 id="pack-exhibits">Your exhibits</h3>
              {exhibits.length === 0 ? (
                <p>No exhibits yet.</p>
              ) : (
                <table className="pack__table">
                  <thead>
                    <tr>
                      <th scope="col">Exhibit</th>
                      <th scope="col">What it is</th>
                      <th scope="col">Dated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exhibits.map((x) => (
                      <tr key={x.id}>
                        <td>
                          <span className="exhibit-tab">Exhibit {x.number}</span>
                        </td>
                        <td>{x.title}</td>
                        <td className="pack__date">{x.date ? mediumDay(x.date) : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            {c.type === "LTB_T6" && (
              <section aria-labelledby="pack-checklist">
                <h3 id="pack-checklist">{HEARING_DAY_TITLE}</h3>
                <ol className="pack__boxes">
                  {HEARING_DAY_CHECKLIST.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ol>
              </section>
            )}

            <section aria-labelledby="pack-notes">
              <h3 id="pack-notes">Your notes</h3>
              {c.notes ? <p className="pack__notes">{c.notes}</p> : <p className="pack__notes pack__empty">No notes yet.</p>}
            </section>

            <section aria-labelledby="pack-help">
              <h3 id="pack-help">Free legal help</h3>
              <ul className="pack__help">
                {LEGAL_HELP.map((h) => (
                  <li key={h.url}>
                    {h.name} ({h.by}): {h.url}
                  </li>
                ))}
              </ul>
            </section>

            <p className="pack__foot">{FOOTER_NOTE}</p>
          </div>
        </article>

        {!isSample && (
          <form className="pack__notes-form" onSubmit={saveNotes} noValidate>
            <TextField
              multiline
              label="Edit your notes"
              hint="Only you see these. They're printed in the pack."
              rows={5}
              maxLength={MAX_NOTES}
              value={draft}
              onChange={(e) => {
                setNotes(e.target.value);
                setNotesState("idle");
              }}
            />
            {notesError && (
              <Notice kind="error" level={3}>
                <p>{notesError}</p>
              </Notice>
            )}
            <div className="pack__actions">
              <Button type="submit" loading={notesState === "saving"}>
                {notesState === "saving" ? "Saving…" : "Save notes"}
              </Button>
              <p className="pack__saved" role="status">
                {notesState === "saved" ? "Notes saved." : ""}
              </p>
            </div>
          </form>
        )}
      </div>

      <ActionBar>
        <Button size="lg" full icon={<Download className="sb-icon" />} onClick={() => void makePdf()} loading={pdf.status === "making"}>
          {pdf.status === "making" ? "Making the PDF…" : "Download PDF"}
        </Button>
        <Button variant="secondary" full icon={<Printer className="sb-icon" />} onClick={() => window.print()}>
          Print
        </Button>
      </ActionBar>
    </div>
  );
}
