/** Tests for the voice loop, with fake speech engines. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import type { TurnReq } from "../../../api/contract";
import { api, configureApi, ensureGuest } from "../api/client";
import { createMockFetch } from "../api/mock";
import { VOICE_NOTICE } from "../copy";
import { FakeRecognition, fakeRecognitionCtor, fakeSynth } from "../voice/fakes";
import { configureVoice } from "../voice/voice";
import { Rehearsal } from "./Rehearsal";

const voices = [
  { name: "Clara", lang: "en-CA", localService: true },
  { name: "Sam", lang: "en-US", localService: true },
];

let now: number;
let turns: TurnReq[];
let caseId: string;

async function setup(opts: { manualSpeech?: boolean; recognition?: boolean } = {}) {
  localStorage.clear();
  FakeRecognition.reset();
  now = 0;
  turns = [];
  const speech = fakeSynth(voices, opts.manualSpeech);
  configureVoice({
    Recognition: opts.recognition === false ? null : fakeRecognitionCtor,
    synth: speech.synth,
    makeUtterance: speech.makeUtterance,
    now: () => now,
  });
  const mock = createMockFetch({ delayMs: 0 });
  configureApi({
    baseUrl: "/api",
    getAuthToken: async () => null,
    fetch: (input, init) => {
      if (String(input).endsWith("/turn")) turns.push(JSON.parse(String(init?.body)));
      return mock(input, init);
    },
  });
  caseId = (await ensureGuest()).sampleCaseId;
  const c = await api("GET /cases/:id", { params: { id: caseId } });
  await api("PUT /cases/:id/timeline", {
    params: { id: caseId },
    body: { events: c.timeline.map(({ id: _id, ...e }) => ({ ...e, approved: true })) },
  });
  render(
    <MemoryRouter initialEntries={[`/cases/${caseId}/rehearse`]}>
      <Routes>
        <Route path="cases/:id/rehearse" element={<Rehearsal />} />
      </Routes>
    </MemoryRouter>,
  );
  return speech;
}

async function startRound() {
  await userEvent.click(screen.getByRole("button", { name: "Start the round" }));
  await screen.findByRole("log");
}

it("shows the voice notice word for word, and offers to keep speech on the device", async () => {
  await setup();
  expect(screen.getByText(VOICE_NOTICE)).toBeTruthy();
  expect(screen.getByText(/Speak or type your answers\./)).toBeTruthy();
  await userEvent.click(await screen.findByRole("button", { name: "Keep my speech on this device" }));
  expect(await screen.findByText("This browser turns your speech into text on this device.")).toBeTruthy();
  expect(FakeRecognition.installs).toBe(1);
});

it("reads replies in the adjudicator's voice, with a Speaking label and Skip; the mic waits", async () => {
  const speech = await setup({ manualSpeech: true });
  await startRound();
  expect(speech.spoken[0]?.text).toBe(""); // the silent unlock, from the tap
  await vi.waitFor(() => expect(speech.isSpeaking()).toBe(true));
  const line = speech.spoken.at(-1)!;
  expect(line.text).toMatch(/Who is here for the tenant\?/);
  expect(line.voice?.name).toBe("Clara");
  expect(screen.getByText("Speaking")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Tap to talk" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).readOnly).toBe(false); // typing still works

  await userEvent.click(screen.getByRole("button", { name: "Skip" }));
  expect(screen.queryByText("Speaking")).toBeNull();
  expect((screen.getByRole("button", { name: "Tap to talk" }) as HTMLButtonElement).disabled).toBe(false);
});

it("gives the other side a different voice", async () => {
  const speech = await setup();
  await startRound();
  await userEvent.type(screen.getByRole("textbox"), "I'm the tenant.");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  await userEvent.type(await screen.findByLabelText("Your opening, to the adjudicator"), "No heat since November 3.");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByText("We sent someone as soon as we heard.");
  await vi.waitFor(() => expect(speech.spoken.some((u) => u.text === "We sent someone as soon as we heard.")).toBe(true));
  const otherSide = speech.spoken.find((u) => u.text === "We sent someone as soon as we heard.")!;
  expect(otherSide.voice?.name).toBe("Sam");
});

it("listens on a tap, shows live captions, and sends the answer with how long the mic was open", async () => {
  await setup();
  await startRound();
  await userEvent.click(await screen.findByRole("button", { name: "Tap to talk" }));
  const rec = FakeRecognition.latest;
  expect(rec.started).toBe(true);
  rec.hear("I'm Sam Rivera,", "the ten");
  expect(await screen.findByText("the ten")).toBeTruthy();
  rec.hear("the tenant."); // no leading space: Safari sends pieces like this
  now = 6_500;
  await userEvent.click(screen.getByRole("button", { name: "Tap to stop" }));
  await screen.findByText("I'm Sam Rivera, the tenant.", { selector: ".turn__text" });
  expect(turns).toHaveLength(1);
  expect(turns[0]).toMatchObject({ text: "I'm Sam Rivera, the tenant.", spokenMs: 6_500 });
});

it("sends typed answers with no spokenMs", async () => {
  await setup();
  await startRound();
  await userEvent.type(screen.getByRole("textbox"), "I'm the tenant.");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByText("I'm the tenant.", { selector: ".turn__text" });
  expect(turns[0]).not.toHaveProperty("spokenMs");
});

it("says so when nothing was heard", async () => {
  await setup();
  await startRound();
  await userEvent.click(await screen.findByRole("button", { name: "Tap to talk" }));
  await userEvent.click(screen.getByRole("button", { name: "Tap to stop" }));
  expect(await screen.findByText("We didn't catch that. Try again, or type your answer.")).toBeTruthy();
  expect(turns).toHaveLength(0);
});

it("drops to typing when the mic is refused", async () => {
  await setup();
  await startRound();
  await userEvent.click(await screen.findByRole("button", { name: "Tap to talk" }));
  FakeRecognition.latest.fail("not-allowed");
  expect(await screen.findByText("Your browser didn't allow the microphone. You can type your answer instead.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Tap to/ })).toBeNull();
  await userEvent.type(screen.getByRole("textbox"), "Typing instead.");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  await screen.findByText("Typing instead.", { selector: ".turn__text" });
});

it("stays quiet with Read replies aloud off, and remembers it", async () => {
  const speech = await setup();
  await userEvent.click(screen.getByRole("switch", { name: "Read replies aloud" }));
  expect(localStorage.getItem("shadowbox.readAloud")).toBe("off");
  await startRound();
  await new Promise((r) => setTimeout(r, 20));
  expect(speech.spoken.filter((u) => u.text)).toHaveLength(0);
});

it("works typed-only when the browser can't listen", async () => {
  await setup({ recognition: false });
  expect(screen.queryByText(VOICE_NOTICE)).toBeNull();
  expect(screen.getByText(/Type your answers\./)).toBeTruthy();
  await startRound();
  expect(screen.queryByRole("button", { name: /Tap to/ })).toBeNull();
  expect(screen.getByRole("textbox")).toBeTruthy();
});
