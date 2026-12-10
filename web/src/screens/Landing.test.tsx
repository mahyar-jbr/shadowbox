/** Tests for the landing page. */
import { render, screen, waitFor, within } from "@testing-library/react";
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

it("shows the headline, the lines we hold and the footer note", () => {
  renderLanding();
  expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Rehearse your hearing out loud.");
  expect(screen.getByRole("heading", { name: "Practice, never advice" })).toBeTruthy();
  expect(screen.getByText(FOOTER_NOTE)).toBeTruthy();
});

it("wakes the backend as it loads", async () => {
  renderLanding();
  await waitFor(() => expect(calls).toContain("GET /api/health"));
});

it("opens the sample case with no account, through a real link", async () => {
  renderLanding();
  const link = screen.getAllByRole("link", { name: "Try the sample case" })[0]!;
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
  await userEvent.click(screen.getAllByRole("link", { name: "Try the sample case" })[0]!);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("The sample case didn't open");
  expect(alert.textContent).toContain(MESSAGES.network);
  expect(screen.getByRole("link", { name: "Go to the start" })).toBeTruthy();

  down = false;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText(/^Case 00000000-/)).toBeTruthy();
});

it("shows the lines we hold, how it works, and where to find free legal help", () => {
  renderLanding();
  const lines = screen.getByRole("region", { name: "The lines we hold" });
  expect(Array.from(lines.querySelectorAll("h3")).map((h) => h.textContent)).toEqual([
    "Practice, never advice",
    "Clarity, not case strength",
    "Private by default",
  ]);
  expect(within(screen.getByRole("region", { name: "How it works" })).getAllByRole("listitem")).toHaveLength(4);
  const help = screen.getByRole("region", { name: "Need advice about your case?" });
  expect(within(help).getAllByRole("link")).toHaveLength(3);
});

it("draws each step and each line, with no score number standing alone in How it works", () => {
  renderLanding();
  const steps = within(screen.getByRole("heading", { name: "How it works" }).closest("section")!).getAllByRole("listitem");
  expect(steps.map((li) => li.querySelector("img")?.getAttribute("src"))).toEqual([
    "/art/spots/notice.svg",
    "/art/spots/evidence.svg",
    "/art/spots/rehearse.svg",
    "/art/spots/clarity.svg",
  ]);
  // A score on its own reads like a grade: the only bare numbers are the tabs, 1 to 4
  const bare = steps.flatMap((li) => [...li.querySelectorAll("*")].filter((el) => /^\s*\d+\s*$/.test(el.textContent ?? "")));
  expect(bare.map((el) => [el.className, el.textContent])).toEqual([1, 2, 3, 4].map((n) => ["landing-step__tab", String(n)]));
  expect(steps[3]!.querySelector("p")?.textContent).not.toMatch(/\d/);
  const lines = screen.getByRole("heading", { name: "The lines we hold" }).closest("section")!;
  expect([...lines.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual([
    "/art/spots/help.svg",
    "/art/spots/ruler.svg",
    "/art/spots/private.svg",
  ]);
  // Drawings and the crowd are decorative: the words beside them say the same
  for (const img of document.querySelectorAll("img")) expect(img.getAttribute("alt")).toBe("");
  expect(document.querySelector(".crowd")?.getAttribute("aria-hidden")).toBe("true");
  expect(document.querySelectorAll(".crowd img")).toHaveLength(7);
});

it("sends Start my own to My cases", async () => {
  renderLanding();
  await userEvent.click(screen.getByRole("link", { name: "Start my own" }));
  expect(await screen.findByText("My cases")).toBeTruthy();
});
