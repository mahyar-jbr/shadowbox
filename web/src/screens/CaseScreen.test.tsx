/** Tests for the case page and its timeline. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { configureApi, ensureGuest } from "../api/client";
import { createMockFetch } from "../api/mock";
import { CaseScreen } from "./CaseScreen";

let sampleId: string;
let mock: ReturnType<typeof createMockFetch>;

beforeEach(async () => {
  localStorage.clear();
  process.env.TZ = "America/Toronto";
  mock = createMockFetch({ delayMs: 0 });
  configureApi({ baseUrl: "/api", getAuthToken: async () => null, fetch: mock });
  sampleId = (await ensureGuest()).sampleCaseId;
});

function renderCase(path = `/cases/${sampleId}`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="cases/:id" element={<CaseScreen />} />
        <Route path="cases/:id/evidence" element={<CaseScreen tab="evidence" />} />
        <Route path="cases/:id/timeline" element={<CaseScreen tab="timeline" />} />
        <Route path="cases/:id/practice" element={<CaseScreen tab="practice" />} />
        <Route path="cases/:id/rehearse" element={<p>Rehearsal</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const timelineItems = () => within(screen.getByRole("list", { name: "Timeline" })).getAllByRole("listitem");

it("opens the case on its cover, with the binder tabs, at the part that needs attention", async () => {
  renderCase();
  expect(await screen.findByRole("heading", { level: 1, name: "No heat, Nov 3 to Dec 14 (sample)" })).toBeTruthy();
  expect(screen.getByText(/^Sample case\./)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Back to the start" }).getAttribute("href")).toBe("/");
  expect(screen.queryByRole("button", { name: "Case settings" })).toBeNull(); // the sample has no settings
  expect(screen.getByRole("tab", { name: "Timeline" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("tab", { name: /^Evidence/ }).textContent).toBe("Evidence6");

  await userEvent.click(screen.getByRole("tab", { name: /^Evidence/ }));
  const files = within(await screen.findByRole("list", { name: "Your evidence" })).getAllByRole("listitem");
  expect(files).toHaveLength(6);
  expect(files[0]?.textContent).toContain("Exhibit 1");
  expect(screen.queryByRole("button", { name: "Add a file" })).toBeNull(); // nothing to add to the sample
});

it("shows the sample timeline oldest first, with Toronto dates and exhibit numbers", async () => {
  renderCase();
  await screen.findByRole("heading", { name: "Check your timeline" });
  const items = timelineItems();
  expect(items).toHaveLength(6);
  expect(items[0]?.querySelector("time")?.getAttribute("dateTime")).toBe("2026-11-03");
  expect(items[0]?.textContent).toContain("Nov 3");
  expect(items[0]?.textContent).toContain("2026");
  expect(items[0]?.textContent).toContain("Exhibit 1");
  expect(items[5]?.textContent).toContain("Dec 2");
  expect(screen.getAllByText("To check")).toHaveLength(6);
  expect(screen.getByText("Rehearsal opens once your timeline looks right.")).toBeTruthy();
});

it("saves the timeline with Looks right, then opens Rehearse and offers practice", async () => {
  renderCase();
  await userEvent.click(await screen.findByRole("button", { name: "Looks right" }));
  expect(await screen.findByText("Timeline saved. You can start practising.")).toBeTruthy();
  expect(screen.getByRole("tab", { name: "Rehearse" }).getAttribute("aria-selected")).toBe("true");
  // Focus moves in an effect just after the message appears, so wait for it rather than race it.
  await vi.waitFor(() => expect(document.activeElement?.textContent).toBe("Timeline saved. You can start practising."));
  await userEvent.click(screen.getByRole("tab", { name: "Timeline" }));
  expect(await screen.findByText("Your timeline is checked.")).toBeTruthy();
  expect(screen.queryByText("To check")).toBeNull();
  expect(screen.queryByRole("button", { name: "Looks right" })).toBeNull();
  await userEvent.click(screen.getByRole("tab", { name: "Rehearse" }));
  expect(await screen.findByRole("button", { name: "Start round 1" })).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Type my answers instead" }));
  expect(await screen.findByText("Rehearsal")).toBeTruthy();
});

it("edits an event in a sheet, which then needs checking again", async () => {
  renderCase();
  await userEvent.click(await screen.findByRole("button", { name: "Looks right" }));
  await userEvent.click(await screen.findByRole("tab", { name: "Timeline" }));
  await screen.findByText("Your timeline is checked.");

  await userEvent.click(screen.getByRole("button", { name: "Edit the event on November 12, 2026" }));
  const sheet = screen.getByRole("dialog", { name: "Edit the event" });
  const what = within(sheet).getByLabelText("What happened");
  await userEvent.clear(what);
  await userEvent.type(what, "Thermostat showed 15°C in the living room.");
  await userEvent.click(within(sheet).getByRole("button", { name: "Save" }));

  expect(await screen.findByText("Thermostat showed 15°C in the living room.")).toBeTruthy();
  expect(screen.getAllByText("To check")).toHaveLength(1);
  expect(screen.getAllByText("Added by you")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Looks right" })).toBeTruthy();
});

it("deletes an event from its sheet, after asking", async () => {
  renderCase();
  await userEvent.click(await screen.findByRole("button", { name: "Edit the event on December 2, 2026" }));
  await userEvent.click(screen.getByRole("button", { name: "Delete this event" }));
  await userEvent.click(screen.getByRole("button", { name: "Keep it" }));
  expect(screen.getByRole("button", { name: "Delete this event" })).toBeTruthy();

  await userEvent.click(screen.getByRole("button", { name: "Delete this event" }));
  await userEvent.click(within(screen.getByRole("group", { name: "Delete this event?" })).getByRole("button", { name: "Delete" }));
  expect(await screen.findByText("Event deleted.")).toBeTruthy();
  expect(timelineItems()).toHaveLength(5);
});

it("adds an event, and says what's missing first", async () => {
  renderCase();
  await userEvent.click(await screen.findByRole("button", { name: "Add an event" }));
  const sheet = screen.getByRole("dialog", { name: "Add an event" });
  await userEvent.click(within(sheet).getByRole("button", { name: "Save" }));
  expect(within(sheet).getByText("Pick the date it happened.")).toBeTruthy();
  expect(within(sheet).getByText("Say what happened.")).toBeTruthy();

  await userEvent.type(within(sheet).getByLabelText("Date"), "2026-11-20");
  await userEvent.type(within(sheet).getByLabelText("What happened"), "Space heaters bought.");
  await userEvent.selectOptions(within(sheet).getByLabelText("Exhibit"), "4");
  await userEvent.click(within(sheet).getByRole("button", { name: "Save" }));

  expect(await screen.findByText("Space heaters bought.")).toBeTruthy();
  const items = timelineItems();
  expect(items).toHaveLength(7);
  expect(items[4]?.textContent).toContain("Nov 20"); // sorted into place
  expect(items[4]?.textContent).toContain("Exhibit 4");
  expect(items[4]?.textContent).toContain("Added by you");
});

it("says plainly when the case can't load, and tries again", async () => {
  let fail = true;
  configureApi({
    fetch: async (input, init) => {
      if (fail) throw new TypeError("Failed to fetch");
      return mock(input, init);
    },
  });
  renderCase();
  expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
  fail = false;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
});
