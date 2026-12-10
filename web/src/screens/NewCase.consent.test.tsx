/** The consent card with a promise added to CONSENT_POINTS (D93's point about Claude): no layout change, same gate. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { configureApi } from "../api/client";
import { createMockFetch } from "../api/mock";
import { CONSENT_INTRO, CONSENT_POINTS } from "../copy";
import { NewCase } from "./NewCase";

// vi.mock runs before the file's own lines, so the added promise is hoisted with it
const { ADDED } = vi.hoisted(() => ({ ADDED: "A test promise about Claude, the AI, added after the others." }));

vi.mock("../copy", async (importOriginal) => {
  const copy = await importOriginal<typeof import("../copy")>();
  return { ...copy, CONSENT_POINTS: [...copy.CONSENT_POINTS, ADDED] };
});

it("shows a sixth promise with its own icon, and still won't create a case without the tick", async () => {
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
  expect(CONSENT_POINTS).toHaveLength(6);
  const promises = within(screen.getByRole("region", { name: CONSENT_INTRO })).getAllByRole("listitem");
  expect(promises.map((li) => li.textContent)).toEqual([...CONSENT_POINTS]);
  for (const li of promises) expect(li.querySelector("svg")).toBeTruthy();

  await userEvent.type(screen.getByLabelText("Short title"), "No heat");
  await userEvent.click(screen.getByRole("button", { name: "Create my case" }));
  expect(screen.getByText('Tick "I understand" to go on.')).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "I understand" }));
  expect(posted).toBe(0);
});
