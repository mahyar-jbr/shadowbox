/**
 * Day or night (SB-73). The choice lives in localStorage "sb-theme": "day", "night", or nothing to
 * follow the device, live. It puts data-theme on <html>, which tokens.css reads; index.html's
 * first-paint script does the same before the page draws, so a dark phone never flashes white.
 * Only where the build sets VITE_NIGHT_THEME=1: anywhere else the app is always Day and nothing
 * here changes the page.
 */
import { useSyncExternalStore } from "react";

export type ThemeChoice = "day" | "night" | "device";
export type Theme = "light" | "dark";

const KEY = "sb-theme";
const DARK = "(prefers-color-scheme: dark)";
/** The browser's own bar, matched to the page (tokens.css's --desk) */
const CHROME: Record<Theme, string> = { light: "#ffffff", dark: "#0d0e10" };

function nightThemeOn(): boolean {
  return import.meta.env.VITE_NIGHT_THEME === "1";
}

/** What the person picked, or "device" while they haven't. */
export function storedChoice(): ThemeChoice {
  try {
    const choice = localStorage.getItem(KEY);
    return choice === "day" || choice === "night" ? choice : "device";
  } catch {
    return "device";
  }
}

function deviceTheme(): Theme {
  return typeof window.matchMedia === "function" && window.matchMedia(DARK).matches ? "dark" : "light";
}

export function themeFor(choice: ThemeChoice): Theme {
  return choice === "day" ? "light" : choice === "night" ? "dark" : deviceTheme();
}

type State = { choice: ThemeChoice; theme: Theme };
let current: State = { choice: "device", theme: "light" };
const listeners = new Set<() => void>();

function apply(next: State) {
  current = next;
  const root = document.documentElement;
  // Colours snap: nothing animates while the theme changes
  root.classList.add("theme-switching");
  root.setAttribute("data-theme", next.theme);
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", next.theme === "dark" ? "dark" : "light");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", CHROME[next.theme]);
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
  listeners.forEach((listener) => listener());
}

/** At start: show the stored choice, and follow the device while there isn't one. Returns a stop. */
export function startTheme(): () => void {
  if (!nightThemeOn()) return () => {};
  const choice = storedChoice();
  apply({ choice, theme: themeFor(choice) });
  const media = typeof window.matchMedia === "function" ? window.matchMedia(DARK) : null;
  const follow = () => {
    if (current.choice === "device") apply({ choice: "device", theme: deviceTheme() });
  };
  media?.addEventListener("change", follow);
  return () => media?.removeEventListener("change", follow);
}

/** Day, Night, or back to the device's. It sticks after a reload. */
export function chooseTheme(choice: ThemeChoice) {
  if (!nightThemeOn()) return;
  try {
    if (choice === "device") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Private mode without storage: it still changes now, just not after a reload
  }
  apply({ choice, theme: themeFor(choice) });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const unsubscribed = () => () => {};

/** The painted scenes with a lamplit copy, beside their Day files: <scene>-night-… in public/art/scenes. */
const NIGHT_SCENES = /\/art\/scenes\/(hero|pack|binder-lock|help-desk|mic-desk)-/g;

/** A scene's picture at night, or every picture in a srcset. */
export function nightPlate(path: string): string {
  return path.replace(NIGHT_SCENES, "/art/scenes/$1-night-");
}

/**
 * Which pictures the painted scenes show: "day" or "night" for a theme someone picked, or "device"
 * while the page follows the device (and in the landing's build-time HTML, where Night is allowed),
 * so the browser picks by prefers-color-scheme itself before the app starts.
 */
export function usePlates(): "day" | "night" | "device" {
  const state = useSyncExternalStore(subscribe, () => current, () => current);
  const building = useSyncExternalStore(unsubscribed, () => false, () => true);
  if (!nightThemeOn()) return "day";
  if (building || state.choice === "device") return "device";
  return state.theme === "dark" ? "night" : "day";
}

/**
 * The choice and the theme on show, and a way to change them. `available` is false where Night is
 * off, and while the landing is rendered to HTML at build time: a page without JavaScript can't switch.
 */
export function useTheme() {
  const state = useSyncExternalStore(subscribe, () => current, () => current);
  const building = useSyncExternalStore(unsubscribed, () => false, () => true);
  return { ...state, choose: chooseTheme, available: nightThemeOn() && !building };
}
