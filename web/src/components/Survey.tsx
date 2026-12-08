/** The two tester questions after a scored round, saved with no name or case. */
import { useId, useState, type SubmitEvent } from "react";
import { ApiRequestError, MESSAGES, api } from "../api/client";
import { Button } from "./Button";
import { Choice, TextField } from "./fields";
import { Notice } from "./notices";

// The ends' words are shown under the scale and read with its first and last options.
const SCALE = [
  { value: "1", label: <>1<span className="sb-visually-hidden">, not at all</span></> },
  { value: "2", label: "2" },
  { value: "3", label: "3" },
  { value: "4", label: "4" },
  { value: "5", label: <>5<span className="sb-visually-hidden">, very much</span></> },
] as const;
const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
] as const;

/** Two questions for testers. Saved with the round's anonymous numbers: no name, no case. */
export function Survey(props: { metricsId: string }) {
  const id = useId();
  const [prepared, setPrepared] = useState<(typeof SCALE)[number]["value"] | null>(null);
  const [advice, setAdvice] = useState<"yes" | "no" | null>(null);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"open" | "sending" | "sent" | "skipped">("open");
  const [error, setError] = useState<string | null>(null);

  if (state === "sent") return <p className="survey__done">Thanks. Your answers are saved with no name or case attached.</p>;
  if (state === "skipped") return null;

  async function send(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (prepared == null || advice == null) {
      setError("Pick an answer for both questions, or tap Skip.");
      return;
    }
    setState("sending");
    setError(null);
    try {
      await api("POST /feedback", {
        body: {
          metricsId: props.metricsId,
          morePrepared: Number(prepared) as 1 | 2 | 3 | 4 | 5,
          feltLikeAdvice: advice === "yes",
          ...(comment.trim() ? { comment: comment.trim() } : {}),
        },
      });
      setState("sent");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : MESSAGES.server);
      setState("open");
    }
  }

  return (
    <form className="survey" onSubmit={send} noValidate aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>Two quick questions</h3>
      <Choice
        legend="Do you feel more prepared?"
        layout="scale"
        options={SCALE}
        ends={["Not at all", "Very much"]}
        value={prepared}
        onChange={setPrepared}
      />
      <Choice legend="Did anything feel like legal advice?" layout="scale" options={YES_NO} value={advice} onChange={setAdvice} />
      <TextField multiline label="Anything else? (optional)" rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
      {error && (
        <Notice kind="error" level={3}>
          <p>{error}</p>
        </Notice>
      )}
      <div className="survey__actions">
        <Button type="submit" loading={state === "sending"}>
          {state === "sending" ? "Sending…" : "Send answers"}
        </Button>
        <Button variant="secondary" onClick={() => setState("skipped")}>
          Skip
        </Button>
      </div>
    </form>
  );
}
