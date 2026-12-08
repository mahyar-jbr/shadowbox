/** Adding evidence: picks files, shrinks photos, uploads, and reads each one. */
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Link, useParams } from "react-router";
import type { Exhibit } from "../../../api/contract";
import { LIMITS, UPLOAD_TYPES } from "../../../api/contract";
import { ApiRequestError, MESSAGES, api, uploadFile } from "../api/client";
import { useCase } from "../api/useCase";
import { FileProblem, prepareFile } from "../lib/photos";
import { RotateCcw, Upload } from "lucide-react";
import { Button, ButtonLink } from "../components/Button";
import { Notice } from "../components/notices";

/** Files go through these steps two at a time. */
const AT_ONCE = 2;

type Item = {
  key: string;
  file: File;
  name: string;
  step: "waiting" | "preparing" | "uploading" | "reading" | "done" | "failed";
  progress: number;
  message?: string;
  /** Set once the server knows the file, so a retry only reads it again. */
  exhibitId?: string;
  uploaded?: boolean;
  exhibitNumber?: number;
  title?: string;
};

const messageOf = (e: unknown) => (e instanceof FileProblem || e instanceof ApiRequestError ? e.message : MESSAGES.server);

export function Evidence() {
  const { id: caseId = "" } = useParams();
  const { state, reload } = useCase(caseId);
  const [items, setItems] = useState<Item[]>([]);
  const [limitError, setLimitError] = useState<string | null>(null);
  const [stuckBusy, setStuckBusy] = useState<Record<string, string>>({});
  const [dragging, setDragging] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const running = useRef(0);
  const queue = useRef<string[]>([]);
  const itemsRef = useRef<Item[]>([]);

  function patch(key: string, change: Partial<Item>) {
    itemsRef.current = itemsRef.current.map((it) => (it.key === key ? { ...it, ...change } : it));
    setItems(itemsRef.current);
  }

  async function process(key: string) {
    const item = itemsRef.current.find((it) => it.key === key);
    if (!item) return;
    try {
      let { exhibitId } = item;
      if (!exhibitId || !item.uploaded) {
        patch(key, { step: "preparing", message: undefined, progress: 0 });
        const prepared = await prepareFile(item.file);
        const link = await api("POST /evidence/upload-url", {
          body: { caseId, fileName: prepared.name, contentType: prepared.type, sizeBytes: prepared.blob.size },
        });
        exhibitId = link.exhibitId;
        patch(key, { step: "uploading", exhibitId, exhibitNumber: link.exhibitNumber });
        await uploadFile(link.upload, prepared.blob, prepared.name, (progress) => patch(key, { progress }));
        patch(key, { uploaded: true });
      }
      patch(key, { step: "reading", message: undefined });
      const read = await api("POST /evidence/:exhibitId/read", { params: { exhibitId: exhibitId! } });
      patch(key, { step: "done", exhibitNumber: read.exhibit.number, title: read.exhibit.title });
      setAnnouncement(`${item.name} added as Exhibit ${read.exhibit.number}.`);
    } catch (e) {
      patch(key, { step: "failed", message: messageOf(e) });
      setAnnouncement(`${item.name} didn't upload.`);
    }
  }

  function pump() {
    while (running.current < AT_ONCE && queue.current.length > 0) {
      const key = queue.current.shift()!;
      running.current++;
      void process(key).finally(() => {
        running.current--;
        pump();
        if (running.current === 0 && queue.current.length === 0) reload();
      });
    }
  }

  function enqueue(keys: string[]) {
    queue.current.push(...keys);
    pump();
  }

  // Slots in use: the case's exhibits, plus files in this session the case doesn't show yet.
  // A file that failed before the server made its exhibit takes no slot.
  const existingIds = new Set(state.status === "ready" ? state.data.exhibits.map((x) => x.id) : []);
  const pendingSlots = items.filter(
    (it) => !(it.step === "failed" && !it.exhibitId) && !(it.exhibitId && existingIds.has(it.exhibitId)),
  ).length;
  const room = LIMITS.filesPerCase - existingIds.size - pendingSlots;

  function addFiles(list: FileList | File[]) {
    const files = Array.from(list);
    if (files.length === 0) return;
    if (files.length > room) {
      setLimitError(
        room <= 0
          ? "This case already has 10 files, the most it can hold."
          : `A case holds up to 10 files. You can add ${room} more.`,
      );
      return;
    }
    setLimitError(null);
    const added: Item[] = files.map((file) => ({ key: crypto.randomUUID(), file, name: file.name, step: "waiting", progress: 0 }));
    itemsRef.current = [...itemsRef.current, ...added];
    setItems(itemsRef.current);
    enqueue(added.map((it) => it.key));
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files) addFiles(e.target.files);
    e.target.value = ""; // the same file can be picked again after a failure
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  }

  async function retryStuck(exhibit: Exhibit) {
    setStuckBusy((b) => ({ ...b, [exhibit.id]: "Reading" }));
    try {
      await api("POST /evidence/:exhibitId/read", { params: { exhibitId: exhibit.id } });
      setStuckBusy((b) => ({ ...b, [exhibit.id]: "" }));
      reload();
    } catch (e) {
      setStuckBusy((b) => ({ ...b, [exhibit.id]: messageOf(e) }));
    }
  }

  if (state.status === "loading") return <p className="loading">Loading your case</p>;
  if (state.status === "error") {
    return (
      <Notice
        kind="error"
        title="Your case didn't load"
        actions={
          <Button variant="secondary" onClick={reload}>
            Try again
          </Button>
        }
      >
        <p>{state.message}</p>
      </Notice>
    );
  }

  const itemExhibitIds = new Set(items.map((it) => it.exhibitId).filter(Boolean));
  const stuck = state.data.exhibits.filter((x) => x.status !== "read" && !itemExhibitIds.has(x.id));
  const allDone = items.length > 0 && items.every((it) => it.step === "done");

  return (
    <div className="evidence">
      <p className="rehearsal__back">
        <Link to={`/cases/${caseId}`}>Back to your case</Link>
      </p>
      <h1>Add evidence</h1>
      <p>Photos, screenshots of texts, emails and PDFs. Up to 10 files for each case.</p>
      <p>Have many screenshots from one text thread? Put them in one PDF.</p>
      <ul className="evidence__notes">
        <li>Text that looks like an account or card number is hidden in what we save.</li>
        <li>Photos are made smaller before upload, which also removes location data.</li>
      </ul>

      <div
        className={`dropzone${dragging ? " dropzone--over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <input
          ref={inputRef}
          id="evidence-files"
          className="sb-visually-hidden"
          type="file"
          multiple
          accept={UPLOAD_TYPES.join(",")}
          onChange={onPick}
          tabIndex={-1}
          aria-hidden="true"
        />
        <Button icon={<Upload className="sb-icon" />} onClick={() => inputRef.current?.click()} aria-describedby="evidence-room">
          Choose files
        </Button>
        <p className="dropzone__hint">or drop them here</p>
        <p className="dropzone__room" id="evidence-room">
          {room > 0 ? `Room for ${room} more ${room === 1 ? "file" : "files"}.` : "This case is full."}
        </p>
      </div>

      {limitError && (
        <Notice kind="error">
          <p>{limitError}</p>
        </Notice>
      )}

      {items.length > 0 && (
        <ul className="upload-list" aria-label="Files you're adding">
          {items.map((it) => (
            <li key={it.key} className={`upload-list__item upload-list__item--${it.step}`}>
              <span className="upload-list__name">{it.name}</span>
              <span className="upload-list__status">{statusText(it)}</span>
              {it.step === "uploading" && (
                <progress className="upload-list__bar" max={1} value={it.progress} aria-label={`Uploading ${it.name}`} />
              )}
              {it.step === "failed" && (
                <Button
                  variant="quiet"
                  icon={<RotateCcw className="sb-icon" />}
                  onClick={() => enqueue([it.key])}
                  aria-label={`Try ${it.name} again`}
                >
                  Try again
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {stuck.length > 0 && (
        <section className="evidence__stuck" aria-labelledby="stuck-title">
          <h2 id="stuck-title">Files that need another try</h2>
          <ul className="upload-list">
            {stuck.map((x) => (
              <li key={x.id} className="upload-list__item upload-list__item--failed">
                <span className="upload-list__name">
                  Exhibit {x.number}: {x.title}
                </span>
                <span className="upload-list__status">
                  {stuckBusy[x.id] || (x.status === "failed" ? "Couldn't be read" : "Not read yet")}
                </span>
                <Button
                  variant="quiet"
                  icon={<RotateCcw className="sb-icon" />}
                  disabled={stuckBusy[x.id] === "Reading"}
                  onClick={() => retryStuck(x)}
                  aria-label={`Try exhibit ${x.number} again`}
                >
                  Try again
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="sb-visually-hidden" role="status">
        {announcement}
      </p>

      {allDone && (
        <p className="evidence__next">
          <ButtonLink to={`/cases/${caseId}`}>Check your timeline</ButtonLink>
        </p>
      )}
    </div>
  );
}

function statusText(it: Item): string {
  switch (it.step) {
    case "waiting":
      return "Waiting";
    case "preparing":
      return "Getting it ready";
    case "uploading":
      return `Uploading ${Math.round(it.progress * 100)}%`;
    case "reading":
      return "Reading the file";
    case "done":
      return `Added as Exhibit ${it.exhibitNumber}${it.title ? `: ${it.title}` : ""}`;
    case "failed":
      return `Didn't upload. ${it.message ?? ""}`.trim();
  }
}
