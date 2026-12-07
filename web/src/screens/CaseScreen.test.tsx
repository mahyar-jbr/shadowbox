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

function renderCase() {
  return render(
    <MemoryRouter initialEntries={[`/cases/${sampleId}`]}>
      <Routes>
        <Route path="cases/:id" element={<CaseScreen />} />
        <Route path="cases/:id/rehearse" element={<p>Rehearsal</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const timelineItems = () => within(screen.getByRole("region", { name: "Timeline" })).getAllByRole("listitem");

it("shows the sample timeline oldest first, with Toronto dates and exhibit numbers", async () => {
  renderCase();
  expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
  expect(screen.getByText(/^Sample case\./)).toBeTruthy();
  const items = timelineItems();
  expect(items).toHaveLength(6);
  expect(items[0]?.textContent).toContain("November 3, 2026");
  expect(items[0]?.textContent).toContain("Exhibit 1");
  expect(items[5]?.textContent).toContain("December 2, 2026");
  expect(screen.getAllByText("To check")).toHaveLength(6);
  expect(screen.getByText("Check your timeline first, then you can practice.")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Add evidence" })).toBeNull();
});

it("saves the timeline with Looks right, then offers practice", async () => {
  renderCase();
  await userEvent.click(await screen.findByRole("button", { name: "Looks right" }));
  expect(await screen.findByText("Timeline saved. You can start practicing.")).toBeTruthy();
  expect(screen.queryByText("To check")).toBeNull();
  expect(screen.getByText("Your timeline is checked.")).toBeTruthy();
  await userEvent.click(screen.getByRole("link", { name: "Start a practice round" }));
  expect(await screen.findByText("Rehearsal")).toBeTruthy();
});

it("edits an event, which then needs checking again", async () => {
  renderCase();
  await userEvent.click(await screen.findByRole("button", { name: "Looks right" }));
  await screen.findByText("Your timeline is checked.");

  await userEvent.click(screen.getByRole("button", { name: "Edit the event on November 12, 2026" }));
  const what = screen.getByLabelText("What happened");
  await userEvent.clear(what);
  await userEvent.type(what, "Thermostat showed 15°C in the living room.");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByText("Thermostat showed 15°C in the living room.")).toBeTruthy();
  expect(screen.getAllByText("To check")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Looks right" })).toBeTruthy();
});

it("deletes an event after asking", async () => {
  renderCase();
  await userEvent.click(await screen.findByRole("button", { name: "Delete the event on December 2, 2026" }));
  await userEvent.click(screen.getByRole("button", { name: "Keep it" }));
  expect(timelineItems()).toHaveLength(6);

  await userEvent.click(screen.getByRole("button", { name: "Delete the event on December 2, 2026" }));
  await userEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(await screen.findByText("Event deleted.")).toBeTruthy();
  expect(timelineItems()).toHaveLength(5);
});

it("adds an event, and says what's missing first", async () => {
  renderCase();
  await userEvent.click(await screen.findByRole("button", { name: "Add an event" }));
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(screen.getByText("Pick the date it happened.")).toBeTruthy();
  expect(screen.getByText("Say what happened.")).toBeTruthy();

  await userEvent.type(screen.getByLabelText("Date"), "2026-11-20");
  await userEvent.type(screen.getByLabelText("What happened"), "Space heaters bought.");
  await userEvent.selectOptions(screen.getByLabelText("Exhibit"), "4");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByText("Space heaters bought.")).toBeTruthy();
  const items = timelineItems();
  expect(items).toHaveLength(7);
  expect(items[4]?.textContent).toContain("November 20, 2026"); // sorted into place
  expect(items[4]?.textContent).toContain("Exhibit 4");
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
