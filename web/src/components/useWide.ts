/**
 * Whether the window is laptop-wide (960px and up), where the binder lies open and screens show
 * more side by side. Follows the window as it's resized; false where there's no window to ask.
 */
import { useSyncExternalStore } from "react";

const QUERY = "(min-width: 960px)";
const query = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(QUERY) : null);

function subscribe(onChange: () => void) {
  const mq = query();
  mq?.addEventListener("change", onChange);
  return () => mq?.removeEventListener("change", onChange);
}

export function useWide(): boolean {
  return useSyncExternalStore(subscribe, () => query()?.matches ?? false, () => false);
}
