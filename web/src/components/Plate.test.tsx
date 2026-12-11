/** Tests for the painted scenes at night (SB-73): the Day picture, the night one, or the browser's pick by the device. */
import { act, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { chooseTheme, nightPlate } from "../lib/theme";
import { Plate } from "./Plate";

const WIDE = { media: "(min-width: 960px)", srcSet: "/art/scenes/mic-desk-wide-1200.webp 1200w, /art/scenes/mic-desk-wide-2400.webp 2400w" };
const scene = () => <Plate sources={[WIDE]} src="/art/scenes/mic-desk-phone-750.webp" srcSet="/art/scenes/mic-desk-phone-750.webp 750w" />;
const sources = (root: ParentNode) => [...root.querySelectorAll("source")].map((s) => `${s.getAttribute("media")} → ${s.getAttribute("srcset")}`);

afterEach(() => {
  act(() => chooseTheme("device"));
  vi.unstubAllEnvs();
});

it("names each scene's night copy beside its Day file, every picture in a srcset", () => {
  expect(nightPlate("/art/scenes/hero-phone-720.webp")).toBe("/art/scenes/hero-night-phone-720.webp");
  expect(nightPlate("/art/scenes/binder-lock-1200.webp 1200w, /art/scenes/binder-lock-2400.webp 2400w")).toBe(
    "/art/scenes/binder-lock-night-1200.webp 1200w, /art/scenes/binder-lock-night-2400.webp 2400w",
  );
  // A drawing with no night copy is left as it is
  expect(nightPlate("/art/scenes/pack.svg")).toBe("/art/scenes/pack.svg");
});

it("is just the Day picture where the build doesn't allow Night, even for a dark device and at build time", () => {
  const { container } = render(scene());
  expect(sources(container)).toEqual([`${WIDE.media} → ${WIDE.srcSet}`]);
  expect(container.querySelector("img")!.getAttribute("src")).toBe("/art/scenes/mic-desk-phone-750.webp");
  expect(container.querySelector("img")!.getAttribute("alt")).toBe("");
  // Even a stored Night choice changes nothing while Night is off
  localStorage.setItem("sb-theme", "night");
  act(() => chooseTheme("night"));
  const html = document.createElement("div");
  html.innerHTML = renderToString(scene());
  expect(sources(html)).toEqual([`${WIDE.media} → ${WIDE.srcSet}`]);
  expect(html.innerHTML).not.toContain("-night-");
  localStorage.clear();
});

describe("with Night allowed", () => {
  beforeEach(() => vi.stubEnv("VITE_NIGHT_THEME", "1"));

  it("lets the browser pick by the device's dark mode until someone chooses, in the build-time HTML too", () => {
    act(() => chooseTheme("device"));
    const expected = [
      `(prefers-color-scheme: dark) and ${WIDE.media} → ${nightPlate(WIDE.srcSet)}`,
      "(prefers-color-scheme: dark) → /art/scenes/mic-desk-night-phone-750.webp 750w",
      `${WIDE.media} → ${WIDE.srcSet}`,
    ];
    const { container } = render(scene());
    expect(sources(container)).toEqual(expected);
    const html = document.createElement("div");
    html.innerHTML = renderToString(scene());
    expect(sources(html)).toEqual(expected);
  });

  it("shows the night copy at night and the Day picture by day, once chosen", () => {
    act(() => chooseTheme("night"));
    const { container, rerender } = render(scene());
    expect(sources(container)).toEqual([`${WIDE.media} → ${nightPlate(WIDE.srcSet)}`]);
    expect(container.querySelector("img")!.getAttribute("src")).toBe("/art/scenes/mic-desk-night-phone-750.webp");
    act(() => chooseTheme("day"));
    rerender(scene());
    expect(sources(container)).toEqual([`${WIDE.media} → ${WIDE.srcSet}`]);
    expect(container.querySelector("img")!.getAttribute("src")).toBe("/art/scenes/mic-desk-phone-750.webp");
  });
});
