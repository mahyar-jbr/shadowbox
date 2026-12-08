/** Tests for the round brief and the first-time microphone check. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { GUEST_NOTE, SCORE_CAPTION } from "../../../api/contract";
import { VOICE_NOTICE } from "../copy";
import { FakeRecognition, fakeRecognitionCtor, fakeSynth } from "../voice/fakes";
import { configureVoice } from "../voice/voice";
import { MicSetup, RoundBrief, savedMode, type AnswerMode } from "./BeforeRound";

function setVoice(recognition = true) {
  FakeRecognition.reset();
  const speech = fakeSynth([]);
  configureVoice({ Recognition: recognition ? fakeRecognitionCtor : null, synth: speech.synth, makeUtterance: speech.makeUtterance, now: () => 0 });
}

beforeEach(() => {
  localStorage.clear();
  setVoice();
});

it("says what the score listens for, with the caption, the guest note and Start round 1", async () => {
  const started: string[] = [];
  render(<RoundBrief round={1} isGuest onStart={() => started.push("voice")} onType={() => started.push("typed")} />);
  const brief = screen.getByRole("region", { name: "Before you start" });
  expect(within(brief).getAllByRole("term").map((t) => t.textContent)).toEqual(["Dates", "Exhibits", "Answers", "Time"]);
  expect(brief.textContent).toContain("The adjudicator runs your practice in the same order as a real LTB hearing. You can pause at any time.");
  expect(brief.textContent).toContain("Answer the question in your first sentence, then explain.");
  expect(brief.textContent).not.toContain("15 minutes");
  expect(brief.textContent).toContain(SCORE_CAPTION);
  expect(brief.textContent).toContain(GUEST_NOTE);
  await userEvent.click(screen.getByRole("button", { name: "Start round 1" }));
  await userEvent.click(screen.getByRole("button", { name: "Type my answers instead" }));
  expect(started).toEqual(["voice", "typed"]);
});

it("keeps the brief behind How your score works after round 1", () => {
  render(<RoundBrief round={3} isGuest={false} compact onStart={() => {}} onType={() => {}} />);
  expect(screen.getByRole("button", { name: "Start round 3" })).toBeTruthy();
  expect(screen.getByText("How your score works")).toBeTruthy();
});

function Setup(props: { onDone: (mode: AnswerMode) => void }) {
  const [open, setOpen] = useState(true);
  return <MicSetup open={open} onClose={() => setOpen(false)} onDone={props.onDone} />;
}

it("explains first, then hears the person's own words before the round", async () => {
  const done: AnswerMode[] = [];
  render(<Setup onDone={(m) => done.push(m)} />);
  const sheet = screen.getByRole("dialog", { name: "Check your microphone" });
  expect(within(sheet).getByText(VOICE_NOTICE)).toBeTruthy();
  expect(within(sheet).getByText("Shadowbox only gets the words, never a recording.")).toBeTruthy();
  expect(FakeRecognition.instances).toHaveLength(0); // no prompt before the explanation

  await userEvent.click(await within(sheet).findByRole("button", { name: "Keep my speech on this device" }));
  expect(await within(sheet).findByText("This browser turns your speech into text on this device.")).toBeTruthy();

  await userEvent.click(within(sheet).getByRole("button", { name: "Turn on the microphone" }));
  expect((within(sheet).getByRole("button", { name: "Waiting to hear you" }) as HTMLButtonElement).disabled).toBe(true);
  FakeRecognition.latest.hear("", "Sam Riv");
  expect(await within(sheet).findByText("Sam Riv")).toBeTruthy();
  FakeRecognition.latest.hear("Sam Rivera, unit 4.");
  expect(await within(sheet).findByText("We can hear you.")).toBeTruthy();
  await userEvent.click(within(sheet).getByRole("button", { name: "Sounds good" }));
  expect(done).toEqual(["voice"]);
  expect(savedMode()).toBe("voice");
});

it("takes a no without blame, and the round is typed", async () => {
  const done: AnswerMode[] = [];
  render(<Setup onDone={(m) => done.push(m)} />);
  await userEvent.click(screen.getByRole("button", { name: "Turn on the microphone" }));
  FakeRecognition.latest.fail("not-allowed");
  expect(await screen.findByText(/^That's fine\. You can type your answers/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try the microphone again" })).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Type my answers" }));
  expect(done).toEqual(["typed"]);
  expect(savedMode()).toBe("typed");
});

it("offers typing only when the browser can't listen", async () => {
  setVoice(false);
  const done: AnswerMode[] = [];
  render(<Setup onDone={(m) => done.push(m)} />);
  expect(screen.getByText(/^Speaking doesn't work in this browser\./)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Turn on the microphone" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Type my answers" }));
  expect(done).toEqual(["typed"]);
});
