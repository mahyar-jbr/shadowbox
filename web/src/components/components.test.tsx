/** Tests for the shared components: roles, names, states and keyboard use. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { Upload } from "lucide-react";
import { FOOTER_NOTE } from "../copy";
import { Button } from "./Button";
import { ExhibitItem } from "./casebits";
import { Checkbox, Choice, TextField } from "./fields";
import { ActionBar, AppBar, Footer, Masthead, TabPanel, Tabs } from "./frame";
import { EmptyState, Notice, StatusChip } from "./notices";
import { Dialog, Sheet } from "./overlays";

async function expectAccessible(container: HTMLElement) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } }, resultTypes: ["violations"] });
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

const SECTIONS = [
  { id: "evidence", label: "Evidence", count: 6 },
  { id: "timeline", label: "Timeline", count: 0 },
  { id: "rehearse", label: "Rehearse" },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

function CaseCover() {
  const [tab, setTab] = useState<Section>("timeline");
  return (
    <MemoryRouter>
      <Masthead
        bar={<AppBar back={{ label: "Back to my cases", to: "/cases" }} title="Round 2" subtitle="No heat, Unit 4" />}
        tabs={<Tabs label="Case sections" tabs={SECTIONS} current={tab} onChange={setTab} />}
      >
        <h1 className="sb-masthead__title">No heat, Unit 4</h1>
      </Masthead>
      <TabPanel id={tab}>
        <p>The {tab} page</p>
      </TabPanel>
      <ActionBar note="Rehearsal opens once your timeline looks right.">
        <Button full>Looks right</Button>
      </ActionBar>
      <Footer />
    </MemoryRouter>
  );
}

it("draws the cover, the binder tabs and their panel, the action bar and the footer", async () => {
  const { container } = render(<CaseCover />);
  expect(screen.getByRole("link", { name: "Back to my cases" }).getAttribute("href")).toBe("/cases");
  const tabs = screen.getAllByRole("tab");
  expect(tabs.map((t) => t.textContent)).toEqual(["Evidence6", "Timeline", "Rehearse"]); // a count of 0 shows nothing
  expect(screen.getByRole("tab", { name: "Timeline" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("tabpanel", { name: "Timeline" }).textContent).toBe("The timeline page");
  expect(screen.getByText("Rehearsal opens once your timeline looks right.")).toBeTruthy();
  expect(screen.getByText(FOOTER_NOTE)).toBeTruthy();
  expect(within(screen.getByRole("navigation", { name: "About Shadowbox" })).getAllByRole("link")).toHaveLength(3);
  await expectAccessible(container);
});

it("moves between tabs with the arrow keys, Home and End, and only the chosen tab is in the Tab order", async () => {
  render(<CaseCover />);
  const user = userEvent.setup();
  const tab = (name: string) => screen.getByRole("tab", { name: new RegExp(`^${name}`) });
  expect(tab("Timeline").tabIndex).toBe(0);
  expect(tab("Evidence").tabIndex).toBe(-1);
  tab("Timeline").focus();
  await user.keyboard("{ArrowRight}");
  expect(document.activeElement).toBe(tab("Rehearse"));
  expect(tab("Rehearse").getAttribute("aria-selected")).toBe("true");
  await user.keyboard("{ArrowRight}"); // wraps around
  expect(document.activeElement).toBe(tab("Evidence"));
  await user.keyboard("{End}");
  expect(document.activeElement).toBe(tab("Rehearse"));
  await user.keyboard("{Home}");
  expect(document.activeElement).toBe(tab("Evidence"));
  await user.keyboard("{ArrowLeft}");
  expect(screen.getByRole("tabpanel").textContent).toBe("The rehearse page");
});

it("shows a busy button as busy, and cross-fades a changed label", () => {
  const { rerender } = render(<Button>Save notes</Button>);
  expect(screen.getByRole("button").querySelector(".sb-btn__label--swap")).toBeNull();
  rerender(<Button loading>Saving…</Button>);
  const busy = screen.getByRole("button", { name: "Saving…" });
  expect(busy.getAttribute("aria-busy")).toBe("true");
  expect((busy as HTMLButtonElement).disabled).toBe(true);
  expect(busy.querySelector(".sb-spinner")?.getAttribute("aria-hidden")).toBe("true");
  expect(busy.querySelector(".sb-btn__label--swap")).toBeTruthy();
});

it("ties a field's hint, count and error to it, and marks it invalid", async () => {
  const { container } = render(
    <>
      <TextField label="Short title" hint="Just for you." count="0 of 80 characters" error="Give your case a short title." />
      <Checkbox label="I understand" description="Your files are private." error='Tick "I understand" to go on.' />
    </>,
  );
  const field = screen.getByLabelText("Short title");
  expect(field.getAttribute("aria-invalid")).toBe("true");
  const described = (field.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent);
  expect(described).toEqual(["Just for you.", "Give your case a short title.", "0 of 80 characters"]);
  const box = screen.getByRole("checkbox", { name: "I understand" });
  expect(box.getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByRole("checkbox", { description: /Your files are private./ })).toBe(box);
  await expectAccessible(container);
});

it("asks one question as large options over real radios, and skips options that aren't ready", async () => {
  const picked: string[] = [];
  function Question() {
    const [value, setValue] = useState<"t6" | "sc" | null>(null);
    return (
      <Choice
        legend="What kind of hearing?"
        options={[
          { value: "t6", label: "Repairs (Form T6)" },
          { value: "sc", label: "Small Claims (coming later)", disabled: true },
        ]}
        value={value}
        onChange={(v) => {
          picked.push(v);
          setValue(v);
        }}
      />
    );
  }
  const { container } = render(<Question />);
  const group = screen.getByRole("group", { name: "What kind of hearing?" });
  expect(within(group).getAllByRole("radio")).toHaveLength(2);
  expect((screen.getByRole("radio", { name: "Small Claims (coming later)" }) as HTMLInputElement).disabled).toBe(true);
  await userEvent.click(screen.getByText("Repairs (Form T6)"));
  expect((screen.getByRole("radio", { name: "Repairs (Form T6)" }) as HTMLInputElement).checked).toBe(true);
  expect(picked).toEqual(["t6"]);
  await expectAccessible(container);
});

it("opens a sheet with focus inside, and closes it with Escape or the scrim", async () => {
  function WithSheet() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Add a file</Button>
        <Sheet title="Add a file" open={open} onClose={() => setOpen(false)}>
          <Button variant="secondary">Choose a photo</Button>
        </Sheet>
      </>
    );
  }
  const { container } = render(<WithSheet />);
  const opener = screen.getByRole("button", { name: "Add a file" });
  await userEvent.click(opener);
  const sheet = screen.getByRole("dialog", { name: "Add a file" });
  expect(document.activeElement).toBe(within(sheet).getByRole("button", { name: "Choose a photo" }));
  expect(document.body.style.overflow).toBe("hidden");
  await expectAccessible(container);
  await userEvent.keyboard("{Escape}");
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(document.activeElement).toBe(opener);
  expect(document.body.style.overflow).toBe("");

  await userEvent.click(opener);
  await userEvent.click(container.ownerDocument.querySelector(".sb-scrim") as HTMLElement);
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("keeps a destructive dialog open on a scrim tap; only its buttons or Escape close it", async () => {
  function WithDialog() {
    const [open, setOpen] = useState(true);
    return (
      <Dialog alert title="Delete this case?" open={open} onClose={() => setOpen(false)} actions={<Button onClick={() => setOpen(false)}>Keep my case</Button>}>
        <p>This can't be undone.</p>
      </Dialog>
    );
  }
  render(<WithDialog />);
  const dialog = screen.getByRole("alertdialog", { name: "Delete this case?" });
  expect(screen.getByRole("alertdialog", { description: "This can't be undone." })).toBe(dialog);
  await userEvent.click(document.querySelector(".sb-scrim") as HTMLElement);
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  await userEvent.keyboard("{Escape}");
  await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
});

it("draws notices, chips and empty states with their roles, words and hidden icons", async () => {
  const { container } = render(
    <>
      <Notice kind="help" title="Free legal help" links={[{ label: "Law Society Referral Service", href: "https://lso.ca/" }]}>
        <p>These free services can help.</p>
      </Notice>
      <Notice kind="error" title="Your answer wasn't sent">
        <p>Check your connection, then try again.</p>
      </Notice>
      <StatusChip tone="working">Reading…</StatusChip>
      <StatusChip tone="done">Read</StatusChip>
      <EmptyState icon={<Upload className="sb-icon" />} title="No files yet" action={<Button variant="secondary">Add a file</Button>}>
        <p>Add photos, screenshots or PDFs, up to 10.</p>
      </EmptyState>
    </>,
  );
  expect(screen.getByRole("region", { name: "Free legal help" })).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("Your answer wasn't sent");
  const link = screen.getByRole("link", { name: /^Law Society Referral Service/ });
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.textContent).toBe("Law Society Referral Service (opens in a new tab)");
  expect(screen.getByText("Reading…").querySelector(".sb-spinner")?.getAttribute("aria-hidden")).toBe("true");
  expect(screen.getByRole("heading", { name: "No files yet" })).toBeTruthy();
  for (const svg of container.querySelectorAll("svg")) expect(svg.getAttribute("aria-hidden")).toBe("true");
  await expectAccessible(container);
});

it("counts the answer time over the limit without stopping anyone, and names the mic for its state", async () => {
  const { AnswerDock } = await import("./round");
  const noop = () => {};
  const dock = (state: "ready" | "listening", left: number) => (
    <AnswerDock
      state={state}
      mode="voice"
      answering="Your answer to the adjudicator"
      timeLimitSec={60}
      timeLeftSec={left}
      budget={null}
      canUseMic
      value=""
      onChange={noop}
      onSend={noop}
      onMic={noop}
      onSkip={noop}
      onToggleMode={noop}
    />
  );
  const { rerender } = render(dock("ready", 60));
  expect(screen.getByRole("timer").getAttribute("aria-label")).toBe("1:00 left");
  expect(screen.getByRole("button", { name: "Start answering" }).getAttribute("aria-pressed")).toBe("false");
  rerender(dock("listening", -12));
  expect(screen.getByRole("timer").textContent).toBe("+0:12over");
  expect(screen.getByRole("timer").getAttribute("aria-label")).toBe("0:12 over the 1:00 limit");
  expect(screen.getByRole("timer").className).toContain("sb-dock__time--over"); // the ochre pill, never red
  expect(screen.getByRole("button", { name: "Stop and send your answer" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("Listening. Tap again when you're done.")).toBeTruthy();
});

it("shows a file on its way as the state it's in: faded while uploading, under the highlighter while read, grey when it failed", () => {
  const { container, rerender } = render(
    <ul>
      <ExhibitItem kind="photo" title="thermostat.jpg" status={{ tone: "working", text: "Uploading…" }} state="uploading" />
    </ul>,
  );
  const item = () => container.querySelector("li")!;
  expect(item().className).toContain("sb-file--uploading");
  rerender(
    <ul>
      <ExhibitItem kind="photo" title="thermostat.jpg" status={{ tone: "working", text: "Reading…" }} state="reading" />
    </ul>,
  );
  expect(item().className).toContain("sb-file--reading");
  rerender(
    <ul>
      <ExhibitItem
        kind="pdf"
        title="Hydro bill"
        status={{ tone: "alert", text: "Couldn't read" }}
        state="failed"
        failed={{ text: "Couldn't be read", action: <button type="button">Try again</button> }}
      />
    </ul>,
  );
  expect(item().className).toContain("sb-file--failed");
  expect(item().textContent).toContain("Couldn't be read");
  // A file waiting to be read isn't grey: it hasn't failed
  rerender(
    <ul>
      <ExhibitItem kind="pdf" title="Hydro bill" status={{ tone: "neutral", text: "Uploaded" }} failed={{ text: "Not read yet", action: null }} />
    </ul>,
  );
  expect(item().className).not.toMatch(/sb-file--(failed|reading|uploading)/);
});

it("lights the room for how the round feels, and says waiting and paused in its name", async () => {
  const { HearingRoom } = await import("./round");
  const room = (mood: "yourturn" | "thinking" | "hushed" | "care" | null, speaking: "adjudicator" | null = null) => (
    <HearingRoom speaking={speaking} listening={false} voice={speaking !== null} lit mood={mood} />
  );
  const { container, rerender } = render(room("yourturn"));
  const root = () => container.querySelector(".sb-room")!;
  expect(root().className).toContain("sb-room--mood-yourturn");
  expect(root().querySelector(".sb-room__focus")).not.toBeNull(); // the light follows the voice
  expect(screen.getByRole("img", { name: "The hearing room in morning light." })).toBeTruthy();
  rerender(room("thinking"));
  expect(screen.getByRole("img", { name: "The hearing room in morning light. Getting the reply…" })).toBeTruthy();
  rerender(room(null, "adjudicator"));
  expect(root().getAttribute("data-speaking")).toBe("adjudicator");
  expect(screen.getByRole("img", { name: "The hearing room in morning light. The adjudicator is speaking." })).toBeTruthy();
  rerender(room("hushed"));
  expect(screen.getByRole("img", { name: "The hearing room in morning light. The round is paused." })).toBeTruthy();
  rerender(room("care"));
  expect(root().className).toContain("sb-room--mood-care");
  expect(screen.getByRole("img", { name: "The hearing room in morning light. The round is paused." })).toBeTruthy();

  // Before a round the room has no moods and no focus: only the empty seats and yours
  rerender(<HearingRoom speaking={null} listening={false} lit empty mood="yourturn" />);
  expect(root().className).not.toContain("sb-room--mood");
  expect(root().querySelector(".sb-room__focus")).toBeNull();
});

it("keeps an exhibit's sticker and the full stop after it on one line", async () => {
  const { Marked } = await import("./round");
  const { container } = render(
    <p>
      <Marked text="My text to him is Exhibit 1. The reply is Exhibit 2, then the photo." />
    </p>,
  );
  const kept = Array.from(container.querySelectorAll(".sb-keep")).map((k) => k.textContent);
  expect(kept).toEqual(["Exhibit 1.", "Exhibit 2,"]);
  expect(container.textContent).toBe("My text to him is Exhibit 1. The reply is Exhibit 2, then the photo.");
});
