/** Tests for the hearing pack view. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { api, configureApi, ensureGuest } from "../api/client";
import { createMockFetch } from "../api/mock";
import { FOOTER_NOTE, LEGAL_HELP } from "../copy";
import { Pack } from "./Pack";

let mock: ReturnType<typeof createMockFetch>;
let patches: unknown[];
let failPack: boolean;

beforeEach(() => {
  localStorage.clear();
  patches = [];
  failPack = false;
  mock = createMockFetch({ delayMs: 0 });
  configureApi({
    baseUrl: "/api",
    getAuthToken: async () => "user-token",
    fetch: async (input, init) => {
      if (init?.method === "PATCH") patches.push(JSON.parse(String(init.body)));
      if (failPack && String(input).includes("/pack/")) throw new TypeError("Failed to fetch");
      return mock(input, init);
    },
  });
});

function renderPack(id: string) {
  render(
    <MemoryRouter initialEntries={[`/cases/${id}/pack`]}>
      <Routes>
        <Route path="cases/:id/pack" element={<Pack />} />
        <Route path="cases/:id" element={<p>Case page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function sampleWithTimelineChecked() {
  const id = (await ensureGuest()).sampleCaseId;
  const c = await api("GET /cases/:id", { params: { id } });
  await api("PUT /cases/:id/timeline", {
    params: { id },
    body: { events: c.timeline.map(({ id: _id, ...e }, i) => ({ ...e, approved: i !== 2 })) },
  });
  return id;
}

it("previews the pack from the case: checked events, exhibits, help links and the footer note", async () => {
  renderPack(await sampleWithTimelineChecked());
  const page = await screen.findByRole("article", { name: "Pack preview" });
  const timeline = within(page).getByRole("region", { name: "Timeline" });
  expect(within(timeline).getAllByRole("listitem")).toHaveLength(5); // only the checked ones
  expect(timeline.textContent).toContain("November 3, 2026");
  expect(timeline.textContent).toContain("(Exhibit 1)");
  expect(within(page).getAllByRole("row")).toHaveLength(7); // header and 6 exhibits
  for (const help of LEGAL_HELP) expect(page.textContent).toContain(help.url);
  expect(within(page).getByText(FOOTER_NOTE)).toBeTruthy();
  expect(screen.queryByLabelText("Edit your notes")).toBeNull(); // the sample case has no notes to edit
  expect(page.querySelector(".pack__details")?.textContent).toBe(
    "File TST-00000-26. Unit 4, 88 Example Avenue, Toronto. Tenant: Sam Rivera. Landlord: Example Property Management Ltd.",
  );
});

it("makes the PDF and links to it, saying how long the link lasts", async () => {
  renderPack(await sampleWithTimelineChecked());
  await userEvent.click(await screen.findByRole("button", { name: "Download PDF" }));
  const link = await screen.findByRole("link", { name: "Open the PDF" });
  expect(link.getAttribute("href")).toMatch(/^data:application\/pdf;base64,/);
  expect(screen.getByText(/The link works for 5 minutes\./)).toBeTruthy();
});

it("says plainly when the PDF can't be made", async () => {
  renderPack(await sampleWithTimelineChecked());
  failPack = true;
  await userEvent.click(await screen.findByRole("button", { name: "Download PDF" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
});

it("saves notes for your own case and shows them in the pack", async () => {
  const { id } = await api("POST /cases", {
    body: { type: "LTB_T6", title: "No heat", details: { fileNumber: "TST-12345-26" }, consent: true },
  });
  renderPack(id);
  const page = await screen.findByRole("article", { name: "Pack preview" });
  expect(page.textContent).toContain("File TST-12345-26.");
  expect(within(page).getByText("No checked events yet.", { exact: false })).toBeTruthy();
  expect(within(page).getByText("No notes yet.")).toBeTruthy();

  await userEvent.type(screen.getByLabelText("Edit your notes"), "Bring the hydro bill.");
  await userEvent.click(screen.getByRole("button", { name: "Save notes" }));
  expect(await screen.findByText("Notes saved.")).toBeTruthy();
  expect(within(page).getByText("Bring the hydro bill.")).toBeTruthy();
  expect(patches).toEqual([{ notes: "Bring the hydro bill." }]);
});
