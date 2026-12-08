/** A new case: consent first, every time, then the case details. */
import { useRef, useState, type SubmitEvent } from "react";
import { useNavigate } from "react-router";
import type { CaseDetails } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api } from "../api/client";
import { CONSENT_CHECKBOX, CONSENT_INTRO, CONSENT_POINTS } from "../copy";
import { isDay } from "../lib/dates";
import { Button } from "../components/Button";
import { Checkbox, Choice, TextField } from "../components/fields";
import { Notice } from "../components/notices";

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
      <Checkbox
        id="consent"
        ref={boxRef}
        label={CONSENT_CHECKBOX}
        checked={checked}
        onChange={(e) => {
          setChecked(e.target.checked);
          if (e.target.checked) setError(false);
        }}
        error={error ? 'Tick "I understand" to go on.' : undefined}
      />
      <Button type="submit">Continue</Button>
    </form>
  );
}

function CaseForm() {
  const navigate = useNavigate();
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

      <Choice
        legend="What kind of hearing?"
        options={[
          { value: "LTB_T6", label: "Landlord and Tenant Board: repairs and maintenance (Form T6)" },
          { value: "SMALL_CLAIMS", label: "Small Claims Court (coming later)", disabled: true },
        ]}
        value="LTB_T6"
        onChange={() => {}}
      />

      <TextField
        ref={titleRef}
        label="Short title"
        hint='Just for you, like "No heat in winter".'
        maxLength={80}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        error={errors.title}
      />

      <TextField
        label="Hearing date, if you know it"
        type="date"
        value={hearingDate}
        onChange={(e) => setHearingDate(e.target.value)}
        error={errors.hearingDate}
      />

      <details className="case-form__details">
        <summary>Details for the roll call (optional)</summary>
        <p className="sb-field__hint">The practice adjudicator reads these out at the start, like a real hearing.</p>
        {DETAIL_FIELDS.map((f) => (
          <TextField
            key={f.key}
            label={f.label}
            maxLength={120}
            value={details[f.key] ?? ""}
            onChange={(e) => setDetails({ ...details, [f.key]: e.target.value })}
          />
        ))}
      </details>

      {problem && (
        <Notice kind="error" title="Your case wasn't created">
          <p>{problem}</p>
        </Notice>
      )}

      <Button type="submit" loading={saving}>
        {saving ? "Creating your case…" : "Create my case"}
      </Button>
    </form>
  );
}
