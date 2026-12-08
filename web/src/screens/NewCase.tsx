/** A new case: a plain page with the case's few facts, and consent asked in the same form, every time, before any file. */
import { useRef, useState, type SubmitEvent } from "react";
import { useNavigate } from "react-router";
import { ChevronDown } from "lucide-react";
import type { CaseDetails } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api } from "../api/client";
import { Button } from "../components/Button";
import { Checkbox, TextField } from "../components/fields";
import { ActionBar, AppBar } from "../components/frame";
import { Notice } from "../components/notices";
import { CONSENT_CHECKBOX, CONSENT_INTRO, CONSENT_POINTS } from "../copy";
import { isDay } from "../lib/dates";
import { markMove } from "../lib/nav";

const DETAIL_FIELDS: { key: keyof CaseDetails; label: string }[] = [
  { key: "fileNumber", label: "LTB file number" },
  { key: "unitAddress", label: "Rental unit address" },
  { key: "tenantName", label: "Tenant name" },
  { key: "landlordName", label: "Landlord or company name" },
];

export function NewCase() {
  const navigate = useNavigate();
  const titleRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [hearingDate, setHearingDate] = useState("");
  const [details, setDetails] = useState<CaseDetails>({});
  const [showDetails, setShowDetails] = useState(false);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; hearingDate?: string; consent?: string }>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function create(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const found: typeof errors = {};
    if (!title.trim()) found.title = "Give your case a short title.";
    if (hearingDate && !isDay(hearingDate)) found.hearingDate = "Pick a real date, or leave it empty.";
    if (!consent) found.consent = 'Tick "I understand" to go on.';
    setErrors(found);
    if (found.title) titleRef.current?.focus();
    else if (found.consent && !found.hearingDate) consentRef.current?.focus();
    if (Object.keys(found).length > 0) return;

    const filled = Object.fromEntries(
      Object.entries(details)
        .map(([k, v]) => [k, v?.trim()])
        .filter(([, v]) => v),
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
      markMove("forward");
      navigate(`/cases/${created.id}`, { viewTransition: true });
    } catch (err) {
      setProblem(err instanceof ApiRequestError ? err.message : MESSAGES.server);
      setSaving(false);
    }
  }

  return (
    <form className="new-case" onSubmit={create} noValidate>
      <AppBar back={{ label: "Back to my cases", to: "/cases" }} title="New case" />
      <div className="page">
        <h1>Start your case</h1>

        <section className="new-case__fact" aria-labelledby="new-case-hearing">
          <p className="sb-field__label" id="new-case-hearing">
            What kind of hearing?
          </p>
          <p>Landlord and Tenant Board: repairs and maintenance (Form T6)</p>
          <p className="new-case__soon">Small Claims Court (coming later)</p>
        </section>

        <TextField
          ref={titleRef}
          label="Short title"
          hint='Just for you, like "No heat in winter".'
          maxLength={80}
          autoComplete="off"
          enterKeyHint="next"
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

        <div className="new-case__details">
          <Button
            variant="quiet"
            className="sb-btn--inline"
            iconAfter={<ChevronDown className={showDetails ? "sb-icon new-case__chevron--open" : "sb-icon"} />}
            aria-expanded={showDetails}
            aria-controls="new-case-details"
            onClick={() => setShowDetails((v) => !v)}
          >
            Details for the roll call (optional)
          </Button>
          <div id="new-case-details" hidden={!showDetails} className="new-case__details-body">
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
          </div>
        </div>

        <section className="new-case__consent" aria-labelledby="new-case-consent">
          <h2 id="new-case-consent" className="new-case__consent-title">
            {CONSENT_INTRO}
          </h2>
          <ul className="new-case__points">
            {CONSENT_POINTS.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <Checkbox
            id="consent"
            ref={consentRef}
            label={CONSENT_CHECKBOX}
            checked={consent}
            onChange={(e) => {
              setConsent(e.target.checked);
              if (e.target.checked) setErrors(({ consent: _c, ...rest }) => rest);
            }}
            error={errors.consent}
          />
        </section>

        {problem && (
          <Notice kind="error" title="Your case wasn't created">
            <p>{problem}</p>
          </Notice>
        )}
      </div>
      <ActionBar>
        <Button type="submit" size="lg" full loading={saving}>
          {saving ? "Creating your case…" : "Create my case"}
        </Button>
      </ActionBar>
    </form>
  );
}
