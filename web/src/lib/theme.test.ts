import { readFileSync } from "node:fs";
import { URL as NodeURL, fileURLToPath } from "node:url";
import { chooseTheme, startTheme, storedChoice, themeFor, useTheme } from "./theme";
import { renderHook } from "@testing-library/react";

/** A device whose dark mode can be switched while the page is open. */
function fakeDevice(dark: boolean) {
  const state = { dark };
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    get matches() {
      return query.includes("dark") ? state.dark : false;
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
  return {
    set(next: boolean) {
      state.dark = next;
      listeners.forEach((listener) => listener());
    },
  };
}

const root = document.documentElement;
let stop = () => {};

beforeEach(() => {
  localStorage.clear();
  root.removeAttribute("data-theme");
  document.head.innerHTML = '<meta name="theme-color" content="#ffffff" /><meta name="color-scheme" content="light" />';
});
afterEach(() => {
  stop();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("changes nothing where the build doesn't allow Night", () => {
  fakeDevice(true);
  stop = startTheme();
  chooseTheme("night");
  expect(root.hasAttribute("data-theme")).toBe(false);
  expect(localStorage.getItem("sb-theme")).toBeNull();
  expect(renderHook(() => useTheme()).result.current.available).toBe(false);
});

describe("where Night is allowed (VITE_NIGHT_THEME=1)", () => {
  beforeEach(() => vi.stubEnv("VITE_NIGHT_THEME", "1"));

  it("follows the device until the person picks, live", () => {
    const device = fakeDevice(true);
    stop = startTheme();
    expect(storedChoice()).toBe("device");
    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(document.querySelector('meta[name="theme-color"]')!.getAttribute("content")).toBe("#0d0e10");
    expect(document.querySelector('meta[name="color-scheme"]')!.getAttribute("content")).toBe("dark");
    device.set(false); // the phone leaves dark mode
    expect(root.getAttribute("data-theme")).toBe("light");
    expect(document.querySelector('meta[name="theme-color"]')!.getAttribute("content")).toBe("#ffffff");
  });

  it("keeps a picked theme after a reload, whatever the device does, until Same as device", () => {
    const device = fakeDevice(false);
    stop = startTheme();
    chooseTheme("night");
    expect(localStorage.getItem("sb-theme")).toBe("night");
    expect(root.getAttribute("data-theme")).toBe("dark");
    device.set(false);
    expect(root.getAttribute("data-theme")).toBe("dark"); // a choice beats the device

    stop();
    stop = startTheme(); // a reload
    expect(root.getAttribute("data-theme")).toBe("dark");
    const { result } = renderHook(() => useTheme());
    expect(result.current).toMatchObject({ choice: "night", theme: "dark", available: true });

    chooseTheme("device");
    expect(localStorage.getItem("sb-theme")).toBeNull();
    expect(root.getAttribute("data-theme")).toBe("light");
    device.set(true);
    expect(root.getAttribute("data-theme")).toBe("dark"); // following the device again
  });

  it("works out Day and Night from a choice", () => {
    fakeDevice(true);
    expect([themeFor("day"), themeFor("night"), themeFor("device")]).toEqual(["light", "dark", "dark"]);
  });
});

it("sets the theme before the first paint, the same way, only where the build marks Night", () => {
  // Node's URL, not the page's: jsdom resolves the test file's address differently
  const html = readFileSync(fileURLToPath(new NodeURL("../../index.html", import.meta.url)), "utf8");
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!).find((s) => s.includes("sb-theme"))!;
  const firstPaint = () => new Function(script)() as void;
  fakeDevice(true);

  firstPaint(); // not marked: stays Day
  expect(root.hasAttribute("data-theme")).toBe(false);

  root.setAttribute("data-night", "1");
  firstPaint();
  expect(root.getAttribute("data-theme")).toBe("dark");
  expect(document.querySelector('meta[name="theme-color"]')!.getAttribute("content")).toBe("#0d0e10");
  localStorage.setItem("sb-theme", "day");
  firstPaint();
  expect(root.getAttribute("data-theme")).toBe("light");
  root.removeAttribute("data-night");
});
