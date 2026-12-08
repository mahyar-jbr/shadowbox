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

/** The checklist as Mahyar approved it, word for word. A change here needs his OK. */
const APPROVED_CHECKLIST = [
  "Find the Zoom link in your Notice of Video Hearing. Test your camera, microphone and internet the day before.",
  "Join a few minutes early, from a quiet place. Have your file number and the rental unit's address ready for the roll call.",
  "Keep this pack and your numbered exhibits where you can see them. When you talk about an event, say its date and its exhibit number.",
  "The LTB's rules say each side gives the other side and the LTB the evidence they will rely on at least 7 days before the hearing, unless the LTB orders otherwise (LTB Rules of Procedure, Rule 19.1).",
  "On your hearing day, you can ask for Tenant Duty Counsel: free legal help at the hearing. Community legal clinics and the Law Society Referral Service can help before then.",
  "If both sides agree, a Dispute Resolution Officer may help you try to settle on the day.",
];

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
  const timeline = within(page).getByRole("region", { name: "Your timeline" });
  expect(within(timeline).getAllByRole("row")).toHaveLength(6); // the header and only the checked ones
  expect(timeline.textContent).toContain("Nov 3, 2026");
  expect(timeline.querySelector(".exhibit-tab")?.textContent).toBe("Exhibit 1");
  const exhibits = within(page).getByRole("region", { name: "Your exhibits" });
  expect(within(exhibits).getAllByRole("row")).toHaveLength(7); // the header and 6 exhibits
  for (const help of LEGAL_HELP) expect(page.textContent).toContain(help.url);
  expect(within(page).getByText(FOOTER_NOTE)).toBeTruthy();
  const checklist = within(page).getByRole("region", { name: "Hearing-day checklist" });
  expect(within(checklist).getAllByRole("listitem").map((li) => li.textContent)).toEqual(APPROVED_CHECKLIST);
  expect(screen.queryByLabelText("Edit your notes")).toBeNull(); // the sample case has no notes to edit
  const facts = Array.from(page.querySelectorAll(".pack__facts > div")).map((d) => [d.querySelector("dt")?.textContent, d.querySelector("dd")?.textContent]);
  expect(facts).toEqual([
    ["Hearing", "January 20, 2027"],
    ["Application", "LTB Form T6, repairs"],
    ["Tenant", "Sam Rivera"],
    ["Landlord", "Example Property Management Ltd."],
    ["Address", "Unit 4, 88 Example Avenue, Toronto"],
    ["File number", "TST-00000-26"],
  ]);
  expect(within(page).getByText("Shadowbox hearing pack")).toBeTruthy();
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
  expect(page.querySelector(".pack__facts")?.textContent).toContain("File numberTST-12345-26");
  expect(within(page).getByText("No checked events yet.", { exact: false })).toBeTruthy();
  expect(within(page).getByText("No notes yet.")).toBeTruthy();

  await userEvent.type(screen.getByLabelText("Edit your notes"), "Bring the hydro bill.");
  await userEvent.click(screen.getByRole("button", { name: "Save notes" }));
  expect(await screen.findByText("Notes saved.")).toBeTruthy();
  expect(within(page).getByText("Bring the hydro bill.")).toBeTruthy();
  expect(patches).toEqual([{ notes: "Bring the hydro bill." }]);
});

it("leaves out the LTB checklist for a Small Claims case", async () => {
  const { id } = await api("POST /cases", { body: { type: "SMALL_CLAIMS", title: "Unpaid invoice", consent: true } });
  renderPack(id);
  const page = await screen.findByRole("article", { name: "Pack preview" });
  expect(within(page).queryByRole("region", { name: "Hearing-day checklist" })).toBeNull();
  expect(within(page).getByRole("region", { name: "Free legal help" })).toBeTruthy();
});
