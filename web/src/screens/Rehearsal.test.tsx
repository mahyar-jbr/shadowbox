/** Tests for the typed practice round and its extras. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { GUEST_NOTE } from "../../../api/contract";
import { api, configureApi, ensureGuest } from "../api/client";
import { CRISIS_TEXT, REFERRAL_TEXT, createMockFetch } from "../api/mock";
import { Rehearsal } from "./Rehearsal";

let caseId: string;
let mock: ReturnType<typeof createMockFetch>;
let turnCalls: number;

async function approveTimeline() {
  const c = await api("GET /cases/:id", { params: { id: caseId } });
  await api("PUT /cases/:id/timeline", {
    params: { id: caseId },
    body: { events: c.timeline.map(({ id: _id, ...e }) => ({ ...e, approved: true })) },
  });
}

beforeEach(async () => {
  localStorage.clear();
  turnCalls = 0;
  mock = createMockFetch({ delayMs: 0 });
  configureApi({
    baseUrl: "/api",
    getAuthToken: async () => null,
    fetch: (input, init) => {
      if (String(input).endsWith("/turn")) turnCalls++;
      return mock(input, init);
    },
  });
  caseId = (await ensureGuest()).sampleCaseId;
});

function renderRehearsal() {
  return render(
    <MemoryRouter initialEntries={[`/cases/${caseId}/rehearse`]}>
      <Routes>
        <Route path="cases/:id/rehearse" element={<Rehearsal />} />
        <Route path="cases/:id" element={<p>Case page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const log = () => screen.getByRole("log", { name: "Hearing transcript" });
const cards = () => Array.from(log().querySelectorAll("article")).map((a) => a.querySelector(".turn__speaker")?.firstChild?.textContent);

async function startRound() {
  renderRehearsal();
  await userEvent.click(screen.getByRole("button", { name: "Start the round" }));
  await screen.findByRole("log");
}

async function say(text: string) {
  const box = screen.getByRole("textbox");
  await userEvent.clear(box);
  await userEvent.type(box, text);
  await userEvent.click(screen.getByRole("button", { name: /^(Send|Try again)$/ }));
}

it("shows the guest note, then the adjudicator opens at roll call", async () => {
  await approveTimeline();
  renderRehearsal();
  expect(screen.getByText(GUEST_NOTE)).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Start the round" }));
  expect(await screen.findByText(/Who is here for the tenant\?/)).toBeTruthy();
  expect(screen.getByText("Part 1 of 6: Roll call")).toBeTruthy();
  expect(screen.getByText("the Board member who decides")).toBeTruthy();
  expect(screen.getByLabelText("Your answer to the adjudicator")).toBe(document.activeElement);
});

it("sends the user back to the timeline when nothing is checked", async () => {
  renderRehearsal();
  await userEvent.click(screen.getByRole("button", { name: "Start the round" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Check your timeline first");
  await userEvent.click(screen.getByRole("link", { name: "Go to your timeline" }));
  expect(await screen.findByText("Case page")).toBeTruthy();
});

it("shows two replies in one turn and says who the user is talking to", async () => {
  await approveTimeline();
  await startRound();
  await say("I'm Sam Rivera, the tenant.");
  expect(await screen.findByLabelText("Your opening, to the adjudicator")).toBeTruthy();
  await say("There was no heat from November 3.");
  await screen.findByText("We sent someone as soon as we heard.");
  expect(cards()).toEqual(["Adjudicator", "You", "Adjudicator", "You", "Landlord's representative", "Adjudicator"]);
  expect(screen.getByText("Part 4 of 6: Landlord's side")).toBeTruthy();
  expect(screen.getByLabelText("Your question for the landlord's representative")).toBeTruthy();
});

it("answers advice with the referral card, word for word", async () => {
  await approveTimeline();
  await startRound();
  await say("Should I ask for a rent abatement?");
  const card = await screen.findByText(REFERRAL_TEXT);
  const notice = card.closest(".sb-notice") as HTMLElement;
  expect(within(notice).getByText("Free legal help")).toBeTruthy();
  const lso = within(notice).getByRole("link", { name: /^Law Society Referral Service/ });
  expect(lso.textContent).toBe("Law Society Referral Service (opens in a new tab)");
  expect(screen.getByRole("textbox")).toBeTruthy(); // the round goes on
});

it("pauses the round on distress, with the crisis card focused", async () => {
  await approveTimeline();
  await startRound();
  await say("test distress");
  const text = await screen.findByText(CRISIS_TEXT);
  expect(text.closest(".sb-notice")).toBe(document.activeElement);
  expect(screen.getByRole("link", { name: "Call or text 9-8-8" }).getAttribute("href")).toBe("tel:988");
  expect(screen.queryByRole("textbox")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Keep practicing" }));
  expect(screen.getByRole("textbox")).toBe(document.activeElement);
});

it("shows the rate limit message without a retry", async () => {
  await approveTimeline();
  await startRound();
  await say("test 429");
  expect((await screen.findByRole("alert")).textContent).toContain("You've practiced a lot today. Come back tomorrow.");
  expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
});

it("keeps the answer after a network error and retries with the same turn id", async () => {
  await approveTimeline();
  const ids: string[] = [];
  let offline = true;
  configureApi({
    fetch: async (input, init) => {
      if (String(input).endsWith("/turn")) {
        ids.push(JSON.parse(String(init?.body)).clientTurnId);
        if (offline) throw new TypeError("Failed to fetch");
      }
      return mock(input, init);
    },
  });
  await startRound();
  await say("I'm the tenant.");
  expect((await screen.findByRole("alert")).textContent).toContain("Check your connection");
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("I'm the tenant.");
  offline = false;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByText("I'm the tenant.", { selector: ".turn__text" });
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("ends when the round is done", async () => {
  await approveTimeline();
  await startRound();
  for (const answer of ["I'm the tenant.", "No heat.", "When did you send someone?", "On November 10.", "That's all."]) await say(answer);
  expect(await screen.findByRole("heading", { name: "The round is over" })).toBeTruthy();
  expect(screen.queryByLabelText(/^Your (answer|opening|question)/)).toBeNull();
});

it("End round stops on screen only", async () => {
  await approveTimeline();
  await startRound();
  await userEvent.click(screen.getByRole("button", { name: "End round" }));
  expect(screen.getByRole("heading", { name: "You ended the round" })).toBeTruthy();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(turnCalls).toBe(0);
});

it("asks for text before sending", async () => {
  await approveTimeline();
  await startRound();
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(screen.getByText("Type your answer first.")).toBeTruthy();
  expect(turnCalls).toBe(0);
});

it("works with the keyboard alone", async () => {
  await approveTimeline();
  renderRehearsal();
  const user = userEvent.setup();
  await screen.findByRole("button", { name: "Exhibits (6)" });
  await user.tab(); // Back to your case
  await user.tab(); // Exhibits
  await user.tab(); // Start the round
  expect(document.activeElement?.textContent).toBe("Start the round");
  await user.keyboard("{Enter}");
  await screen.findByRole("log");
  expect(document.activeElement).toBe(screen.getByRole("textbox")); // focus lands in the answer box
  await user.keyboard("I'm Sam Rivera, the tenant.");
  await user.keyboard("{Control>}{Enter}{/Control}"); // Ctrl+Enter sends
  await screen.findByText("I'm Sam Rivera, the tenant.", { selector: ".turn__text" });
  expect(document.activeElement).toBe(screen.getByRole("textbox"));
  await user.keyboard("No heat since November 3.");
  await user.tab(); // to Send
  expect(document.activeElement?.textContent).toBe("Send");
  await user.keyboard("{Enter}");
  await screen.findByText("We sent someone as soon as we heard.");
});

describe("extras", () => {
  it("shows a word budget instead of a clock", async () => {
    await approveTimeline();
    await startRound();
    expect(screen.getByText("0 of about 150 words")).toBeTruthy();
    await userEvent.type(screen.getByRole("textbox"), "I'm the tenant here.");
    expect(screen.getByText("4 of about 150 words")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("0 of about 450 words")).toBeTruthy(); // the opening gets three minutes
    expect(screen.getByRole("textbox").getAttribute("aria-describedby")).toBe("answer-count");
  });

  it("says plainly when an answer runs long", async () => {
    await approveTimeline();
    await startRound();
    const box = screen.getByRole("textbox");
    await userEvent.click(box);
    await userEvent.paste(Array.from({ length: 151 }, () => "word").join(" "));
    const line = screen.getByText("151 words. About 150 fit in one minute.");
    expect(line.className).toContain("rehearsal__over");
  });

  it("opens the exhibits in a sheet, keeps focus inside, and closes with Close or Escape", async () => {
    await approveTimeline();
    await startRound();
    const toggle = await screen.findByRole("button", { name: "Exhibits (6)" });
    await userEvent.click(toggle);
    const sheet = screen.getByRole("dialog", { name: "Your exhibits" });
    expect(sheet.getAttribute("aria-modal")).toBe("true");
    expect(sheet.contains(document.activeElement)).toBe(true);
    expect(within(sheet).getAllByRole("listitem")).toHaveLength(6);
    expect(within(sheet).getByRole("link", { name: "View exhibit 3 (opens in a new tab)" })).toBeTruthy();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    for (let i = 0; i < 8; i++) await userEvent.tab();
    expect(sheet.contains(document.activeElement)).toBe(true);

    await userEvent.click(within(sheet).getByRole("button", { name: "Close" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "Your exhibits" })).toBeNull());
    expect(document.activeElement).toBe(toggle);

    await userEvent.click(toggle);
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "Your exhibits" })).toBeNull());
    expect(document.activeElement).toBe(toggle);
  });

  it("pauses and resumes without losing the answer", async () => {
    await approveTimeline();
    await startRound();
    await userEvent.type(screen.getByRole("textbox"), "Half an answer");
    await userEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.getByText("The round is paused. Take the time you need.")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Keep practicing" }));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("Half an answer");
    expect(turnCalls).toBe(0);
  });
});
