/** The hearing pack: a printable preview, the PDF, and the user's notes. */
import { useId, useState, type SubmitEvent } from "react";
import { Link, useParams } from "react-router";
import { HEARING_DAY_CHECKLIST, HEARING_DAY_TITLE } from "../../../api/checklist";
import type { PackRes } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api, loadGuest } from "../api/client";
import { useCase } from "../api/useCase";
import { FOOTER_NOTE, LEGAL_HELP } from "../copy";
import { byDay, formatDay } from "../lib/dates";

const MAX_NOTES = 2000;

/** The hearing pack: a preview built from the case, notes, and a PDF from the API. */
export function Pack() {
  const { id: caseId = "" } = useParams();
  const { state, reload, replace } = useCase(caseId);
  const isSample = loadGuest()?.sampleCaseId === caseId;
  const notesId = useId();
  const [notes, setNotes] = useState<string | null>(null);
  const [notesState, setNotesState] = useState<"idle" | "saving" | "saved">("idle");
  const [notesError, setNotesError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ status: "idle" | "making" } | { status: "ready"; data: PackRes } | { status: "error"; message: string }>({
    status: "idle",
  });

  if (state.status === "loading") return <p className="loading">Loading your case</p>;
  if (state.status === "error") {
    return (
      <div className="notice notice--error" role="alert">
        <p className="notice__title">Your case didn't load</p>
        <p>{state.message}</p>
        <button className="button" type="button" onClick={reload}>
          Try again
        </button>
      </div>
    );
  }

  const c = state.data;
  const events = byDay(c.timeline.filter((e) => e.approved));
  const exhibits = [...c.exhibits].sort((a, b) => a.number - b.number);
  const draft = notes ?? c.notes ?? "";
  const details = [
    c.details.fileNumber && `File ${c.details.fileNumber}`,
    c.details.unitAddress,
    c.details.tenantName && `Tenant: ${c.details.tenantName}`,
    c.details.landlordName && `Landlord: ${c.details.landlordName}`,
  ].filter(Boolean);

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

  return (
    <div className="pack">
      <div className="pack__controls">
        <p className="rehearsal__back">
          <Link to={`/cases/${c.id}`}>Back to your case</Link>
        </p>
        <h1>Hearing pack</h1>
        <p>Your timeline, your exhibit list and your notes on one page, to have with you on the day.</p>
        <div className="pack__actions">
          <button className="button" type="button" onClick={() => void makePdf()} disabled={pdf.status === "making"}>
            {pdf.status === "making" ? "Making the PDF" : "Download PDF"}
          </button>
          <button className="button button--secondary" type="button" onClick={() => window.print()}>
            Print
          </button>
        </div>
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
          <div className="notice notice--error" role="alert">
            <p className="notice__title">The PDF wasn't made</p>
            <p>{pdf.message}</p>
          </div>
        )}
      </div>

      <article className="pack__page" aria-label="Pack preview">
        <header className="pack__head">
          <h2 className="pack__title">{c.title}</h2>
          {c.hearingDate && <p>Hearing on {formatDay(c.hearingDate)}</p>}
          {details.length > 0 && <p className="pack__details">{details.map((d) => String(d).replace(/\.+$/, "")).join(". ")}.</p>}
        </header>

        <section aria-labelledby="pack-timeline">
          <h3 id="pack-timeline">Timeline</h3>
          {events.length === 0 ? (
            <p>
              No checked events yet. <Link to={`/cases/${c.id}`}>Check your timeline</Link> and they'll show here.
            </p>
          ) : (
            <ol className="pack__timeline">
              {events.map((e) => (
                <li key={e.id}>
                  <time dateTime={e.date}>{formatDay(e.date)}</time>
                  <span>
                    {e.what}
                    {e.exhibitNumber !== undefined && <> (Exhibit {e.exhibitNumber})</>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-labelledby="pack-exhibits">
          <h3 id="pack-exhibits">Exhibit list</h3>
          {exhibits.length === 0 ? (
            <p>No exhibits yet.</p>
          ) : (
            <table className="pack__exhibits">
              <thead>
                <tr>
                  <th scope="col">Exhibit</th>
                  <th scope="col">What it is</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                {exhibits.map((x) => (
                  <tr key={x.id}>
                    <td>{x.number}</td>
                    <td>{x.title}</td>
                    <td>{x.date ? formatDay(x.date) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section aria-labelledby="pack-notes">
          <h3 id="pack-notes">Your notes</h3>
          {c.notes ? <p className="pack__notes">{c.notes}</p> : <p className="pack__empty">No notes yet.</p>}
        </section>

        {c.type === "LTB_T6" && (
          <section aria-labelledby="pack-checklist">
            <h3 id="pack-checklist">{HEARING_DAY_TITLE}</h3>
            <ol className="pack__checklist">
              {HEARING_DAY_CHECKLIST.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
          </section>
        )}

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
      </article>

      {!isSample && (
        <form className="pack__notes-form" onSubmit={saveNotes} noValidate>
          <div className="field">
            <label className="field__label" htmlFor={notesId}>
              Edit your notes
            </label>
            <p className="field__hint" id={`${notesId}-hint`}>
              Only you see these. They're printed in the pack.
            </p>
            <textarea
              className="field__input"
              id={notesId}
              rows={5}
              maxLength={MAX_NOTES}
              value={draft}
              aria-describedby={`${notesId}-hint`}
              onChange={(e) => {
                setNotes(e.target.value);
                setNotesState("idle");
              }}
            />
          </div>
          {notesError && (
            <p className="field__error" role="alert">
              {notesError}
            </p>
          )}
          <div className="pack__actions">
            <button className="button" type="submit" disabled={notesState === "saving"}>
              {notesState === "saving" ? "Saving" : "Save notes"}
            </button>
            <p className="pack__saved" role="status">
              {notesState === "saved" ? "Notes saved." : ""}
            </p>
          </div>
        </form>
      )}
    </div>
  );
}
