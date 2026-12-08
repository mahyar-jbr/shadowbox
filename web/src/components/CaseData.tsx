/** The Your case data section: delete date, the one-time extension, and Delete my case. */
import { useState } from "react";
import { useNavigate } from "react-router";
import type { CaseRes } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api } from "../api/client";
import { DELETE_EXTENSION } from "../copy";
import { Button } from "./Button";
import { Notice } from "./notices";
import { Dialog } from "./overlays";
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
          <p>{DELETE_EXTENSION}</p>
          <Button variant="secondary" onClick={() => void extend()} loading={busy === "extend"} disabled={busy !== null}>
            {busy === "extend" ? "Saving…" : "Keep it until after my hearing"}
          </Button>
        </div>
      )}

      <p className="case-data__status" role="status">
        {status}
      </p>

      {problem && (
        <Notice kind="error" level={3}>
          <p>{problem}</p>
        </Notice>
      )}

      <Button variant="danger" onClick={() => setConfirming(true)}>
        Delete my case
      </Button>

      <Dialog
        alert
        open={confirming}
        onClose={() => {
          if (busy !== "delete") setConfirming(false);
        }}
        title="Delete this case now?"
        actions={
          <>
            <Button variant="danger" full onClick={() => void deleteCase()} loading={busy === "delete"}>
              {busy === "delete" ? "Deleting…" : "Delete my case now"}
            </Button>
            <Button variant="secondary" full onClick={() => setConfirming(false)} disabled={busy === "delete"}>
              Keep my case
            </Button>
          </>
        }
      >
        <p>Your files, timeline and practice rounds are deleted right away. This can't be undone.</p>
      </Dialog>
    </section>
  );
}
