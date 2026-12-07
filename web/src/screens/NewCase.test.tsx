/** Tests for consent and the new case form. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import type { CreateCaseReq } from "../../../api/contract";
import { configureApi } from "../api/client";
import { createMockFetch } from "../api/mock";
import { CONSENT_INTRO, CONSENT_POINTS } from "../copy";
import { NewCase } from "./NewCase";

let sent: CreateCaseReq[];

beforeEach(() => {
  localStorage.clear();
  sent = [];
  const mock = createMockFetch({ delayMs: 0 });
  configureApi({
    baseUrl: "/api",
    getAuthToken: async () => "user-token",
    fetch: (input, init) => {
      if (String(input).endsWith("/cases") && init?.method === "POST") sent.push(JSON.parse(String(init.body)));
      return mock(input, init);
    },
  });
});

function CaseStandIn() {
  return <p>Case {useParams().id}</p>;
}

function renderNewCase() {
  return render(
    <MemoryRouter initialEntries={["/cases/new"]}>
      <Routes>
        <Route path="cases/new" element={<NewCase />} />
        <Route path="cases/:id" element={<CaseStandIn />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function agree() {
  await userEvent.click(screen.getByRole("checkbox", { name: "I understand" }));
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
}

it("shows the consent copy word for word", () => {
  renderNewCase();
  expect(screen.getByText(CONSENT_INTRO)).toBeTruthy();
  const points = screen.getAllByRole("listitem").map((li) => li.textContent);
  expect(points).toEqual([...CONSENT_POINTS]);
  expect(points).toContain(
    "Everything is deleted after 30 days, or right away when you tap Delete my case. If your hearing is later, you can choose to keep it until the day after your hearing (60 days at most).",
  );
  expect(screen.queryByLabelText("Short title")).toBeNull();
});

it("won't go on until I understand is ticked", async () => {
  renderNewCase();
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(screen.getByText('Tick "I understand" to go on.')).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "I understand" }));
  expect(screen.queryByLabelText("Short title")).toBeNull();
  await agree();
  expect(screen.getByRole("heading", { name: "Start your case" })).toBeTruthy();
});

it("offers T6 now and Small Claims later", async () => {
  renderNewCase();
  await agree();
  expect((screen.getByRole("radio", { name: /Form T6/ }) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByRole("radio", { name: /Small Claims/ }) as HTMLInputElement).disabled).toBe(true);
});

it("needs a title, then creates the case with consent and opens it", async () => {
  renderNewCase();
  await agree();
  await userEvent.click(screen.getByRole("button", { name: "Create my case" }));
  expect(screen.getByText("Give your case a short title.")).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByLabelText("Short title"));
  expect(sent).toHaveLength(0);

  await userEvent.type(screen.getByLabelText("Short title"), "  No heat in winter ");
  await userEvent.type(screen.getByLabelText("Hearing date, if you know it"), "2027-02-10");
  await userEvent.click(screen.getByText("Details for the roll call (optional)"));
  await userEvent.type(screen.getByLabelText("LTB file number"), "TST-12345-26");
  await userEvent.click(screen.getByRole("button", { name: "Create my case" }));

  expect(await screen.findByText(/^Case [0-9a-f-]{36}$/)).toBeTruthy();
  expect(sent).toEqual([
    { type: "LTB_T6", title: "No heat in winter", hearingDate: "2027-02-10", details: { fileNumber: "TST-12345-26" }, consent: true },
  ]);
});

it("leaves out the optional parts when they're empty", async () => {
  renderNewCase();
  await agree();
  await userEvent.type(screen.getByLabelText("Short title"), "Mould");
  await userEvent.click(screen.getByRole("button", { name: "Create my case" }));
  await screen.findByText(/^Case /);
  expect(sent).toEqual([{ type: "LTB_T6", title: "Mould", consent: true }]);
});

it("asks for consent again for the next new case", async () => {
  const first = renderNewCase();
  await agree();
  first.unmount();
  renderNewCase();
  expect(screen.getByRole("checkbox", { name: "I understand" })).toBeTruthy();
  expect((screen.getByRole("checkbox", { name: "I understand" }) as HTMLInputElement).checked).toBe(false);
});
