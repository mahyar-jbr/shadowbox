/**
 * The Timeline tab: the events read from the files, on a spine in date order. Each can be
 * edited or deleted in a sheet, new ones added, and Looks right checks them all.
 */
import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import type { Exhibit, TimelineEvent } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api } from "../api/client";
import { byDay, formatDay, isDay, shortDay } from "../lib/dates";
import { Button, IconButton } from "./Button";
import { TextField } from "./fields";
import { ActionBar } from "./frame";
import { Notice, StatusChip } from "./notices";
import { Sheet } from "./overlays";
import { CalendarRibbon } from "./CalendarRibbon";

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

/** One event on the spine: the day and year, what happened, its exhibit, and Edit. */
function EventRow(props: { event: TimelineEvent; onEdit: () => void; disabled: boolean }) {
  const { event } = props;
  return (
    <li className={event.source === "user" ? "sb-event sb-event--user" : "sb-event"}>
      <time className="sb-event__date" dateTime={event.date} title={formatDay(event.date)}>
        <span className="sb-event__day">{shortDay(event.date)}</span>
        <span className="sb-event__year">{event.date.slice(0, 4)}</span>
      </time>
      <div className="sb-event__body">
        <p className="sb-event__what">{event.what}</p>
        <p className="sb-event__meta">
          {event.exhibitNumber !== undefined && <span className="exhibit-tab">Exhibit {event.exhibitNumber}</span>}
          {event.source === "user" && <StatusChip tone="you">Added by you</StatusChip>}
          {!event.approved && <StatusChip>To check</StatusChip>}
        </p>
      </div>
      <IconButton
        label={`Edit the event on ${formatDay(event.date)}`}
        icon={<Pencil className="sb-icon" />}
        onClick={props.onEdit}
        disabled={props.disabled}
      />
    </li>
  );
}

export function Timeline(props: {
  caseId: string;
  hearingDate?: string;
  events: TimelineEvent[];
  exhibits: Exhibit[];
  onSaved: (timeline: TimelineEvent[]) => void;
  /** After Looks right, so the case can open the Rehearse tab. */
  onApproved?: () => void;
}) {
  const { caseId, exhibits, onSaved } = props;
  const events = byDay(props.events);
  const [editing, setEditing] = useState<TimelineEvent | "new" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const statusRef = useRef<HTMLElement>(null);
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

  async function approveAll() {
    const ok = await save(
      events.map((e) => ({ ...e, approved: true })),
      "Timeline saved. You can start practising.",
    );
    if (ok) props.onApproved?.();
  }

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
      <h2>Check your timeline</h2>
      {events.length === 0 ? (
        <p>No events yet. Add the first one below.</p>
      ) : (
        <p>Check each date and exhibit number. Practice uses only a checked timeline.</p>
      )}

      {events.some((e) => e.approved) && <CalendarRibbon events={events} hearingDate={props.hearingDate} />}

      {events.length > 0 && (
        <ol className="sb-timeline" aria-label="Timeline">
          {events.map((event) => (
            <EventRow key={event.id} event={event} onEdit={() => setEditing(event)} disabled={saving} />
          ))}
        </ol>
      )}

      <Button variant="quiet" icon={<Plus className="sb-icon" />} onClick={() => setEditing("new")} disabled={saving}>
        Add an event
      </Button>

      {error && (
        <Notice kind="error" title="That didn't save" level={3}>
          <p>{error}</p>
        </Notice>
      )}

      {allChecked && <p className="timeline__done">Your timeline is checked.</p>}
      {status && (
        <Notice kind="done" className="timeline__status" focusable ref={statusRef}>
          <p>{status}</p>
        </Notice>
      )}

      {!allChecked && events.length > 0 && (
        <ActionBar note="Rehearsal opens once your timeline looks right.">
          <Button size="lg" full icon={<Check className="sb-icon" />} onClick={() => void approveAll()} loading={saving && editing === null}>
            {saving && editing === null ? "Saving…" : "Looks right"}
          </Button>
        </ActionBar>
      )}

      <Sheet title={editing === "new" ? "Add an event" : "Edit the event"} open={editing !== null} onClose={() => setEditing(null)}>
        {editing !== null && (
          <EventForm
            key={editing === "new" ? "new" : editing.id}
            exhibits={exhibits}
            initial={
              editing === "new"
                ? { date: "", what: "", exhibitNumber: "" }
                : { date: editing.date, what: editing.what, exhibitNumber: editing.exhibitNumber?.toString() ?? "" }
            }
            saving={saving}
            onCancel={() => setEditing(null)}
            onSave={(draft) => saveDraft(editing, draft)}
            onDelete={editing === "new" ? undefined : () => void remove(editing)}
          />
        )}
      </Sheet>
    </div>
  );
}

function EventForm(props: {
  exhibits: Exhibit[];
  initial: Draft;
  saving: boolean;
  onCancel: () => void;
  onSave: (draft: Draft) => Promise<boolean>;
  onDelete?: () => void;
}) {
  const [draft, setDraft] = useState(props.initial);
  const [errors, setErrors] = useState<{ date?: string; what?: string }>({});
  const [confirming, setConfirming] = useState(false);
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
      <TextField label="Date" type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} error={errors.date} />
      <TextField
        multiline
        label="What happened"
        rows={3}
        maxLength={MAX_WHAT}
        value={draft.what}
        onChange={(e) => setDraft({ ...draft, what: e.target.value })}
        error={errors.what}
      />
      <div className="sb-field">
        <label className="sb-field__label" htmlFor={`${id}-exhibit`}>
          Exhibit
        </label>
        <select
          className="sb-field__input"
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
        <Button type="submit" loading={props.saving}>
          {props.saving ? "Saving…" : "Save"}
        </Button>
        <Button variant="secondary" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
      {props.onDelete &&
        (confirming ? (
          <div className="event-form__confirm" role="group" aria-label="Delete this event?">
            <p>Delete this event?</p>
            <div className="event-form__actions">
              <Button variant="danger" onClick={props.onDelete} disabled={props.saving}>
                Delete
              </Button>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                Keep it
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="quiet" icon={<Trash2 className="sb-icon" />} onClick={() => setConfirming(true)}>
            Delete this event
          </Button>
        ))}
    </form>
  );
}
