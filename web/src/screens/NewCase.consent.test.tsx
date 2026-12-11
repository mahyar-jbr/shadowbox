/** The consent card with the promises about the AI (D93) and its voices (SB-88): no layout change, same gate. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { configureApi } from "../api/client";
import { createMockFetch } from "../api/mock";
import { CONSENT_INTRO, CONSENT_POINTS } from "../copy";
import { NewCase } from "./NewCase";

it("shows the promises about the AI and its voices, each with its own icon, and still won't create a case without the tick", async () => {
  let posted = 0;
  const mock = createMockFetch({ delayMs: 0 });
  configureApi({
    baseUrl: "/api",
    getAuthToken: async () => "user-token",
    fetch: (input, init) => {
      if (String(input).endsWith("/cases") && init?.method === "POST") posted++;
      return mock(input, init);
    },
  });
  render(
    <MemoryRouter initialEntries={["/cases/new"]}>
      <Routes>
        <Route path="cases/new" element={<NewCase />} />
      </Routes>
    </MemoryRouter>,
  );
  expect(CONSENT_POINTS).toHaveLength(7);
  const promises = within(screen.getByRole("region", { name: CONSENT_INTRO })).getAllByRole("listitem");
  expect(promises.map((li) => li.textContent)).toEqual([...CONSENT_POINTS]);
  expect(promises.filter((li) => /\bClaude\b/.test(li.textContent ?? ""))).toHaveLength(1);
  expect(promises.filter((li) => /\bPolly\b/.test(li.textContent ?? ""))).toHaveLength(1);
  for (const li of promises) expect(li.querySelector("svg")).toBeTruthy();

  await userEvent.type(screen.getByLabelText("Short title"), "No heat");
  await userEvent.click(screen.getByRole("button", { name: "Create my case" }));
  expect(screen.getByText('Tick "I understand" to go on.')).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "I understand" }));
  expect(posted).toBe(0);
});
