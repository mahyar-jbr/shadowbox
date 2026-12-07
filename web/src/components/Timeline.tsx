/** The case timeline: events by date, Looks right, and edit, add and delete. */
import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import type { Exhibit, TimelineEvent } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api } from "../api/client";
import { byDay, formatDay, isDay } from "../lib/dates";

type Draft = { date: string; what: string; exhibitNumber: string };
type NewEvent = Omit<TimelineEvent, "id">;

const MAX_WHAT = 300;

function toRequest(events: readonly (TimelineEvent | NewEvent)[]): NewEvent[] {
  return events.map(({ date, what, exhibitNumber, source, approved }) => ({
    date,
    what,
    ...(exhibitNumber === undefined ? {} : { exhibitNumber }),
    source,
    approved,
  }));
}

export function Timeline(props: {
  caseId: string;
  events: TimelineEvent[];
  exhibits: Exhibit[];
  onSaved: (timeline: TimelineEvent[]) => void;
}) {
  const { caseId, exhibits, onSaved } = props;
  const events = byDay(props.events);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [saves, setSaves] = useState(0);

  // After each save, move focus to the message so screen readers hear what happened.
  useEffect(() => {
    if (saves > 0) statusRef.current?.focus();
  }, [saves]);

  const toCheck = events.filter((e) => !e.approved).length;
  const allChecked = events.length > 0 && toCheck === 0;

  async function save(next: (TimelineEvent | NewEvent)[], message: string) {
    setSaving(true);
    setError(null);
    try {
      const res = await api("PUT /cases/:id/timeline", { params: { id: caseId }, body: { events: toRequest(next) } });
      onSaved(res.timeline);
      setEditing(null);
      setConfirmDelete(null);
      setStatus(message);
      setSaves((n) => n + 1);
      return true;
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : MESSAGES.server);
      return false;
    } finally {
      setSaving(false);
    }
  }

  const approveAll = () =>
    save(
      events.map((e) => ({ ...e, approved: true })),
      "Timeline saved. You can start practicing.",
    );

  const saveDraft = (target: TimelineEvent | "new", draft: Draft) => {
    const changed: NewEvent = {
      date: draft.date,
      what: draft.what.trim(),
      ...(draft.exhibitNumber ? { exhibitNumber: Number(draft.exhibitNumber) } : {}),
      source: "user",
      approved: false,
    };
    const next = target === "new" ? [...events, changed] : events.map((e) => (e.id === target.id ? changed : e));
    return save(next, target === "new" ? "Event added. Check it, then tap Looks right." : "Event saved. Check it, then tap Looks right.");
  };

  const remove = (target: TimelineEvent) =>
    save(
      events.filter((e) => e.id !== target.id),
      "Event deleted.",
    );

  return (
    <div className="timeline">
      {events.length === 0 && <p>No events yet. Add the first one below.</p>}

      <ol className="timeline__list">
        {events.map((event) => (
          <li key={event.id} className="timeline__item">
            {editing === event.id ? (
              <EventForm
                exhibits={exhibits}
                initial={{ date: event.date, what: event.what, exhibitNumber: event.exhibitNumber?.toString() ?? "" }}
                saving={saving}
                onCancel={() => setEditing(null)}
                onSave={(draft) => saveDraft(event, draft)}
              />
            ) : (
              <>
                <p className="timeline__date">
                  <time dateTime={event.date}>{formatDay(event.date)}</time>
                  {event.exhibitNumber !== undefined && <span className="exhibit-tab">Exhibit {event.exhibitNumber}</span>}
                </p>
                <p className="timeline__what">{event.what}</p>
                {confirmDelete === event.id ? (
                  <div className="timeline__confirm" role="group" aria-label="Delete this event?">
                    <p>Delete this event?</p>
                    <button className="button button--small" type="button" disabled={saving} onClick={() => remove(event)}>
                      Delete
                    </button>
                    <button className="button button--secondary button--small" type="button" onClick={() => setConfirmDelete(null)}>
                      Keep it
                    </button>
                  </div>
                ) : (
                  <div className="timeline__actions">
                    {!event.approved && <span className="timeline__flag">To check</span>}
                    <button
                      className="link-button"
                      type="button"
                      aria-label={`Edit the event on ${formatDay(event.date)}`}
                      onClick={() => setEditing(event.id)}
                      disabled={saving || editing !== null}
                    >
                      Edit
                    </button>
                    <button
                      className="link-button"
                      type="button"
                      aria-label={`Delete the event on ${formatDay(event.date)}`}
                      onClick={() => setConfirmDelete(event.id)}
                      disabled={saving || editing !== null}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ol>

      {editing === "new" ? (
        <div className="timeline__item">
          <EventForm
            exhibits={exhibits}
            initial={{ date: "", what: "", exhibitNumber: "" }}
            saving={saving}
            onCancel={() => setEditing(null)}
            onSave={(draft) => saveDraft("new", draft)}
          />
        </div>
      ) : (
        <button className="button button--secondary" type="button" onClick={() => setEditing("new")} disabled={saving || editing !== null}>
          Add an event
        </button>
      )}

      {error && (
        <div className="notice notice--error" role="alert">
          <p className="notice__title">That didn't save</p>
          <p>{error}</p>
        </div>
      )}

      <div className="timeline__approve">
        {allChecked ? (
          <p className="timeline__done">Your timeline is checked.</p>
        ) : (
          events.length > 0 && (
            <>
              <p>Check each date and exhibit number. Practice uses only a checked timeline.</p>
              <button className="button" type="button" onClick={approveAll} disabled={saving || editing !== null}>
                {saving ? "Saving" : "Looks right"}
              </button>
            </>
          )
        )}
        <p className="timeline__status" role="status" tabIndex={-1} ref={statusRef}>
          {status}
        </p>
      </div>
    </div>
  );
}

function EventForm(props: {
  exhibits: Exhibit[];
  initial: Draft;
  saving: boolean;
  onCancel: () => void;
  onSave: (draft: Draft) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(props.initial);
  const [errors, setErrors] = useState<{ date?: string; what?: string }>({});
  const id = useId();

  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const found: typeof errors = {};
    if (!isDay(draft.date)) found.date = "Pick the date it happened.";
    if (!draft.what.trim()) found.what = "Say what happened.";
    setErrors(found);
    if (Object.keys(found).length === 0) void props.onSave(draft);
  }

  return (
    <form className="event-form" onSubmit={submit} noValidate>
      <div className="field">
        <label className="field__label" htmlFor={`${id}-date`}>
          Date
        </label>
        <input
          className="field__input"
          id={`${id}-date`}
          type="date"
          value={draft.date}
          onChange={(e) => setDraft({ ...draft, date: e.target.value })}
          aria-invalid={errors.date ? true : undefined}
          aria-describedby={errors.date ? `${id}-date-error` : undefined}
        />
        {errors.date && (
          <p className="field__error" id={`${id}-date-error`}>
            {errors.date}
          </p>
        )}
      </div>
      <div className="field">
        <label className="field__label" htmlFor={`${id}-what`}>
          What happened
        </label>
        <textarea
          className="field__input"
          id={`${id}-what`}
          rows={3}
          maxLength={MAX_WHAT}
          value={draft.what}
          onChange={(e) => setDraft({ ...draft, what: e.target.value })}
          aria-invalid={errors.what ? true : undefined}
          aria-describedby={errors.what ? `${id}-what-error` : undefined}
        />
        {errors.what && (
          <p className="field__error" id={`${id}-what-error`}>
            {errors.what}
          </p>
        )}
      </div>
      <div className="field">
        <label className="field__label" htmlFor={`${id}-exhibit`}>
          Exhibit
        </label>
        <select
          className="field__input"
          id={`${id}-exhibit`}
          value={draft.exhibitNumber}
          onChange={(e) => setDraft({ ...draft, exhibitNumber: e.target.value })}
        >
          <option value="">No exhibit</option>
          {props.exhibits.map((x) => (
            <option key={x.id} value={x.number}>
              Exhibit {x.number}: {x.title}
            </option>
          ))}
        </select>
      </div>
      <div className="event-form__actions">
        <button className="button" type="submit" disabled={props.saving}>
          {props.saving ? "Saving" : "Save"}
        </button>
        <button className="button button--secondary" type="button" onClick={props.onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
