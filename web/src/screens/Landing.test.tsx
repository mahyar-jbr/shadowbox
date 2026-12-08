/** Tests for the landing page. */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthProvider } from "../auth/AuthContext";
import { createMockAuth } from "../auth/mockAuth";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { MESSAGES, configureApi } from "../api/client";
import { createMockFetch } from "../api/mock";
import { Layout } from "../components/Layout";
import { FOOTER_NOTE } from "../copy";
import { Landing } from "./Landing";
import { OpenSample } from "./OpenSample";

function CaseStandIn() {
  const { id } = useParams();
  return <p>Case {id}</p>;
}

function renderLanding() {
  return render(
    <AuthProvider client={createMockAuth()}>
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Landing />} />
            <Route path="sample" element={<OpenSample />} />
            <Route path="cases/:id" element={<CaseStandIn />} />
            <Route path="cases" element={<p>My cases</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

let calls: string[];

beforeEach(() => {
  localStorage.clear();
  calls = [];
  const mock = createMockFetch({ delayMs: 0 });
  configureApi({
    baseUrl: "/api",
    getAuthToken: async () => null,
    fetch: (input, init) => {
      calls.push(`${init?.method ?? "GET"} ${String(input)}`);
      return mock(input, init);
    },
  });
});

it("shows the line and the footer note", () => {
  renderLanding();
  expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  expect(screen.getByText("Practice, never legal advice.")).toBeTruthy();
  expect(screen.getByText(FOOTER_NOTE)).toBeTruthy();
});

it("wakes the backend as it loads", async () => {
  renderLanding();
  await waitFor(() => expect(calls).toContain("GET /api/health"));
});

it("opens the sample case with no account, through a real link", async () => {
  renderLanding();
  const link = screen.getByRole("link", { name: "Try the sample case" });
  expect(link.getAttribute("href")).toBe("/sample");
  await userEvent.click(link);
  expect(await screen.findByText(/^Case 00000000-/)).toBeTruthy();
  expect(calls.filter((c) => c === "POST /api/guest")).toHaveLength(1);
});

it("says plainly when the sample case can't open, and tries again", async () => {
  let down = true;
  const mock = createMockFetch({ delayMs: 0 });
  configureApi({
    fetch: async (input, init) => {
      if (down && init?.method === "POST") throw new TypeError("Failed to fetch");
      return mock(input, init);
    },
  });
  renderLanding();
  await userEvent.click(screen.getByRole("link", { name: "Try the sample case" }));
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("The sample case didn't open");
  expect(alert.textContent).toContain(MESSAGES.network);
  expect(screen.getByRole("link", { name: "Go to the start" })).toBeTruthy();

  down = false;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText(/^Case 00000000-/)).toBeTruthy();
});

it("shows the three rules", () => {
  renderLanding();
  const rules = screen.getByRole("region", { name: "What Shadowbox will never do" });
  expect(rules.textContent).toContain("Give legal advice.");
  expect(rules.textContent).toContain("Judge your case.");
  expect(rules.textContent).toContain("Share your files.");
});

it("sends Start my own to My cases", async () => {
  renderLanding();
  await userEvent.click(screen.getByRole("link", { name: "Start my own" }));
  expect(await screen.findByText("My cases")).toBeTruthy();
});
