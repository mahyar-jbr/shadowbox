/** The Your case data section: delete date, the one-time extension, and Delete my case. */
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { CaseRes } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api } from "../api/client";
import { formatDay, todayInToronto } from "../lib/dates";

const deleteDay = (iso: string) => formatDay(todayInToronto(new Date(iso)));

/** The delete date, the one-time extension, and Delete my case. Own cases only. */
export function CaseData(props: { data: CaseRes; onChange: (update: Partial<CaseRes>) => void }) {
  const { data } = props;
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"extend" | "delete" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const confirmRef = useRef<HTMLDivElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const [focusOn, setFocusOn] = useState<"confirm" | "delete" | null>(null);

  // Move focus after the confirm box opens or closes, so keyboard and screen reader users follow along.
  useEffect(() => {
    if (focusOn === "confirm") confirmRef.current?.focus();
    if (focusOn === "delete") deleteRef.current?.focus();
  }, [focusOn]);

  async function extend() {
    setBusy("extend");
    setProblem(null);
    try {
      const updated = await api("PATCH /cases/:id", { params: { id: data.id }, body: { extendDelete: true } });
      props.onChange({ deleteAfter: updated.deleteAfter, canExtendDelete: updated.canExtendDelete });
      setStatus(`Your case is now kept until ${deleteDay(updated.deleteAfter)}.`);
    } catch (e) {
      setProblem(e instanceof ApiRequestError ? e.message : MESSAGES.server);
    } finally {
      setBusy(null);
    }
  }

  async function deleteCase() {
    setBusy("delete");
    setProblem(null);
    try {
      await api("DELETE /cases/:id", { params: { id: data.id } });
      navigate("/cases", { replace: true, state: { deleted: data.title } });
    } catch (e) {
      setProblem(e instanceof ApiRequestError ? e.message : MESSAGES.server);
      setBusy(null);
    }
  }

  return (
    <section className="case__section case-data" aria-labelledby="data-title">
      <h2 id="data-title">Your case data</h2>
      <p>
        Everything in this case is deleted on <strong>{deleteDay(data.deleteAfter)}</strong>.
      </p>

      {data.canExtendDelete && (
        <div className="case-data__extend">
          <p>
            Your hearing is after that date. You can choose, once, to keep your case until the day after your hearing,
            60 days after you started it at most.
          </p>
          <button className="button button--secondary" type="button" onClick={() => void extend()} disabled={busy !== null}>
            {busy === "extend" ? "Saving" : "Keep it until after my hearing"}
          </button>
        </div>
      )}

      <p className="case-data__status" role="status">
        {status}
      </p>

      {problem && (
        <div className="notice notice--error" role="alert">
          <p>{problem}</p>
        </div>
      )}

      {confirming ? (
        <div className="case-data__confirm" ref={confirmRef} tabIndex={-1} role="group" aria-labelledby="confirm-title">
          <p id="confirm-title" className="case-data__confirm-title">
            Delete this case now?
          </p>
          <p>Your files, timeline and practice rounds are deleted right away. This can't be undone.</p>
          <div className="case-data__actions">
            <button className="button button--danger" type="button" onClick={() => void deleteCase()} disabled={busy !== null}>
              {busy === "delete" ? "Deleting" : "Delete my case now"}
            </button>
            <button
              className="button button--secondary"
              type="button"
              onClick={() => {
                setConfirming(false);
                setFocusOn("delete");
              }}
              disabled={busy === "delete"}
            >
              Keep my case
            </button>
          </div>
        </div>
      ) : (
        <button
          ref={deleteRef}
          className="button button--danger-outline"
          type="button"
          onClick={() => {
            setConfirming(true);
            setFocusOn("confirm");
          }}
        >
          Delete my case
        </button>
      )}
    </section>
  );
}
