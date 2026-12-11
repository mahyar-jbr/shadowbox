/**
 * Each new page says where you are. The tab's title follows the page's heading ("Hearing pack |
 * Shadowbox"), and after a move from another page, focus goes to that heading unless the page has
 * already put it somewhere (the answer box, a saved note). A screen reader then reads the new page's
 * name, and Tab carries on from the top of it. The first page you open leaves focus to the browser.
 */
import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

/** The landing's title, as in index.html. */
export const HOME_TITLE = "Shadowbox: rehearse your hearing out loud";

/** A page's title in the tab and in a screen reader's window list. */
function pageTitle(heading: string) {
  return `${heading} | Shadowbox`;
}

export function useNewPage() {
  const { pathname } = useLocation();
  const last = useRef<string | null>(null);
  useEffect(() => {
    // A real move, not a second run of the same page's effect
    const moved = last.current !== null && last.current !== pathname;
    last.current = pathname;
    // The page may still be loading: say it once its heading is in
    const say = () => {
      const main = document.getElementById("main");
      const heading = main?.querySelector<HTMLElement>("h1");
      const name = heading?.textContent?.replace(/\s+/g, " ").trim();
      if (!main || !heading || !name) return false;
      document.title = pathname === "/" ? HOME_TITLE : pageTitle(name);
      // Focus is free when it's nowhere, or still on the frame around the page (a footer link,
      // the app bar); a place the page chose, or an open dialog, keeps it
      const at = document.activeElement;
      const free = at === null || at === document.body || (!main.contains(at) && at.closest('[aria-modal="true"]') === null);
      if (moved && free) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      return true;
    };
    if (say()) return;
    const main = document.getElementById("main");
    if (!main) return;
    const watch = new MutationObserver(() => {
      if (say()) watch.disconnect();
    });
    watch.observe(main, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, [pathname]);
}
