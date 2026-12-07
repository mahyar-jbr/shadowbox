/** The two tester questions after a scored round, saved with no name or case. */
import { useId, useState, type SubmitEvent } from "react";
import { ApiRequestError, MESSAGES, api } from "../api/client";

const SCALE = [
  { value: 1, label: "1, not at all" },
  { value: 2, label: "2" },
  { value: 3, label: "3" },
  { value: 4, label: "4" },
  { value: 5, label: "5, very much" },
] as const;

/** Two questions for testers. Saved with the round's anonymous numbers: no name, no case. */
export function Survey(props: { metricsId: string }) {
  const id = useId();
  const [prepared, setPrepared] = useState<number | null>(null);
  const [advice, setAdvice] = useState<boolean | null>(null);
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
          morePrepared: prepared as 1 | 2 | 3 | 4 | 5,
          feltLikeAdvice: advice,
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
      <fieldset className="survey__question">
        <legend>Do you feel more prepared?</legend>
        <div className="survey__scale">
          {SCALE.map((o) => (
            <label key={o.value} className="survey__choice">
              <input type="radio" name={`${id}-prepared`} value={o.value} checked={prepared === o.value} onChange={() => setPrepared(o.value)} />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="survey__question">
        <legend>Did anything feel like legal advice?</legend>
        <div className="survey__scale">
          <label className="survey__choice">
            <input type="radio" name={`${id}-advice`} checked={advice === true} onChange={() => setAdvice(true)} />
            <span>Yes</span>
          </label>
          <label className="survey__choice">
            <input type="radio" name={`${id}-advice`} checked={advice === false} onChange={() => setAdvice(false)} />
            <span>No</span>
          </label>
        </div>
      </fieldset>
      <div className="field">
        <label className="field__label" htmlFor={`${id}-comment`}>
          Anything else? (optional)
        </label>
        <textarea className="field__input" id={`${id}-comment`} rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      <div className="survey__actions">
        <button className="button" type="submit" disabled={state === "sending"}>
          {state === "sending" ? "Sending" : "Send answers"}
        </button>
        <button className="button button--secondary" type="button" onClick={() => setState("skipped")}>
          Skip
        </button>
      </div>
    </form>
  );
}
