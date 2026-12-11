/** Tests for the hearing room at night (SB-73): its own picture and name, and the lights going down when the theme changes. */
import { act, render, screen } from "@testing-library/react";
import { chooseTheme } from "../lib/theme";
import { HearingRoom } from "./round";

const back = (container: HTMLElement) => container.querySelector<HTMLImageElement>(".sb-room__back:not(.sb-room__back--leaving)")!;
const leaving = (container: HTMLElement) => container.querySelector<HTMLImageElement>(".sb-room__back--leaving");

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("VITE_NIGHT_THEME", "1");
  act(() => chooseTheme("day"));
});

afterEach(() => {
  act(() => chooseTheme("device"));
  vi.unstubAllEnvs();
});

it("is the same room by lamplight at night, named for it", () => {
  act(() => chooseTheme("night"));
  const { container } = render(<HearingRoom speaking="adjudicator" listening={false} voice lit />);
  expect(screen.getByRole("img", { name: "The hearing room at night. The adjudicator is speaking." })).toBeTruthy();
  expect(back(container).getAttribute("src")).toBe("/art/room/room-night-1200.webp");
  expect(back(container).getAttribute("srcset")).toContain("/art/room/room-night-2400.webp 2400w");
  expect(leaving(container)).toBeNull();
});

it("fades the old picture out over the new one when the theme changes, then lets it go", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const { container } = render(<HearingRoom speaking={null} listening={false} lit empty />);
  expect(screen.getByRole("img", { name: "The hearing room in morning light. The seats are still empty." })).toBeTruthy();
  act(() => chooseTheme("night"));
  expect(back(container).getAttribute("src")).toBe("/art/room/room-night-1200.webp");
  expect(leaving(container)?.getAttribute("src")).toBe("/art/room/room-lit-1200.webp");
  expect(screen.getByRole("img", { name: "The hearing room at night. The seats are still empty." })).toBeTruthy();
  // The fade takes --duration-slow (900ms); the old picture is gone by 1.2s either way
  act(() => vi.advanceTimersByTime(1200));
  expect(leaving(container)).toBeNull();
});

it("changes at once in the crisis pause, where nothing in the room moves", () => {
  const { container } = render(<HearingRoom speaking={null} listening={false} lit mood="care" />);
  act(() => chooseTheme("night"));
  expect(back(container).getAttribute("src")).toBe("/art/room/room-night-1200.webp");
  expect(leaving(container)).toBeNull();
});
