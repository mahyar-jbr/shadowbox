/** A new case: consent first, every time, then the case details. */
import { useId, useRef, useState, type SubmitEvent } from "react";
import { useNavigate } from "react-router";
import type { CaseDetails } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api } from "../api/client";
import { CONSENT_CHECKBOX, CONSENT_INTRO, CONSENT_POINTS } from "../copy";
import { isDay } from "../lib/dates";

const DETAIL_FIELDS: { key: keyof CaseDetails; label: string }[] = [
  { key: "fileNumber", label: "LTB file number" },
  { key: "unitAddress", label: "Rental unit address" },
  { key: "tenantName", label: "Tenant name" },
  { key: "landlordName", label: "Landlord or company name" },
];

export function NewCase() {
  const [step, setStep] = useState<"consent" | "details">("consent");
  return step === "consent" ? <Consent onAgree={() => setStep("details")} /> : <CaseForm />;
}

function Consent(props: { onAgree: () => void }) {
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState(false);
  const boxRef = useRef<HTMLInputElement>(null);

  function next(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!checked) {
      setError(true);
      boxRef.current?.focus();
      return;
    }
    props.onAgree();
  }

  return (
    <form className="consent" onSubmit={next} noValidate>
      <h1>Your files and your privacy</h1>
      <p className="consent__intro">{CONSENT_INTRO}</p>
      <ul className="consent__points">
        {CONSENT_POINTS.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
      <div className="checkbox">
        <input
          id="consent"
          type="checkbox"
          ref={boxRef}
          checked={checked}
          onChange={(e) => {
            setChecked(e.target.checked);
            if (e.target.checked) setError(false);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "consent-error" : undefined}
        />
        <label htmlFor="consent">{CONSENT_CHECKBOX}</label>
      </div>
      {error && (
        <p className="field__error" id="consent-error">
          Tick "I understand" to go on.
        </p>
      )}
      <button className="button" type="submit">
        Continue
      </button>
    </form>
  );
}

function CaseForm() {
  const navigate = useNavigate();
  const id = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [hearingDate, setHearingDate] = useState("");
  const [details, setDetails] = useState<CaseDetails>({});
  const [errors, setErrors] = useState<{ title?: string; hearingDate?: string }>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function create(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const found: typeof errors = {};
    if (!title.trim()) found.title = "Give your case a short title.";
    if (hearingDate && !isDay(hearingDate)) found.hearingDate = "Pick a real date, or leave it empty.";
    setErrors(found);
    if (found.title) titleRef.current?.focus();
    if (Object.keys(found).length > 0) return;

    const filled = Object.fromEntries(
      Object.entries(details).map(([k, v]) => [k, v?.trim()]).filter(([, v]) => v),
    ) as CaseDetails;
    setSaving(true);
    setProblem(null);
    try {
      const created = await api("POST /cases", {
        body: {
          type: "LTB_T6",
          title: title.trim(),
          ...(hearingDate ? { hearingDate } : {}),
          ...(Object.keys(filled).length > 0 ? { details: filled } : {}),
          consent: true,
        },
      });
      navigate(`/cases/${created.id}`);
    } catch (err) {
      setProblem(err instanceof ApiRequestError ? err.message : MESSAGES.server);
      setSaving(false);
    }
  }

  return (
    <form className="case-form" onSubmit={create} noValidate>
      <h1>Start your case</h1>

      <fieldset className="field">
        <legend className="field__label">What kind of hearing?</legend>
        <div className="checkbox">
          <input id={`${id}-t6`} type="radio" name="type" value="LTB_T6" checked readOnly />
          <label htmlFor={`${id}-t6`}>Landlord and Tenant Board: repairs and maintenance (Form T6)</label>
        </div>
        <div className="checkbox">
          <input id={`${id}-sc`} type="radio" name="type" value="SMALL_CLAIMS" disabled />
          <label htmlFor={`${id}-sc`}>Small Claims Court (coming later)</label>
        </div>
      </fieldset>

      <div className="field">
        <label className="field__label" htmlFor={`${id}-title`}>
          Short title
        </label>
        <p className="field__hint" id={`${id}-title-hint`}>
          Just for you, like "No heat in winter".
        </p>
        <input
          className="field__input"
          id={`${id}-title`}
          ref={titleRef}
          maxLength={80}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? `${id}-title-hint ${id}-title-error` : `${id}-title-hint`}
        />
        {errors.title && (
          <p className="field__error" id={`${id}-title-error`}>
            {errors.title}
          </p>
        )}
      </div>

      <div className="field">
        <label className="field__label" htmlFor={`${id}-date`}>
          Hearing date, if you know it
        </label>
        <input
          className="field__input"
          id={`${id}-date`}
          type="date"
          value={hearingDate}
          onChange={(e) => setHearingDate(e.target.value)}
          aria-invalid={errors.hearingDate ? true : undefined}
          aria-describedby={errors.hearingDate ? `${id}-date-error` : undefined}
        />
        {errors.hearingDate && (
          <p className="field__error" id={`${id}-date-error`}>
            {errors.hearingDate}
          </p>
        )}
      </div>

      <details className="case-form__details">
        <summary>Details for the roll call (optional)</summary>
        <p className="field__hint">The practice adjudicator reads these out at the start, like a real hearing.</p>
        {DETAIL_FIELDS.map((f) => (
          <div className="field" key={f.key}>
            <label className="field__label" htmlFor={`${id}-${f.key}`}>
              {f.label}
            </label>
            <input
              className="field__input"
              id={`${id}-${f.key}`}
              maxLength={120}
              value={details[f.key] ?? ""}
              onChange={(e) => setDetails({ ...details, [f.key]: e.target.value })}
            />
          </div>
        ))}
      </details>

      {problem && (
        <div className="notice notice--error" role="alert">
          <p className="notice__title">Your case wasn't created</p>
          <p>{problem}</p>
        </div>
      )}

      <button className="button" type="submit" disabled={saving}>
        {saving ? "Creating your case" : "Create my case"}
      </button>
    </form>
  );
}
