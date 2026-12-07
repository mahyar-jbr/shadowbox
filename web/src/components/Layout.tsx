import { Link, Outlet } from "react-router";
import { FOOTER_NOTE } from "../copy";

/** The frame around every screen: skip link, header, the screen, and the footer note. */
export function Layout() {
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="shell__header">
        <Link className="wordmark" to="/">
          Shadowbox
        </Link>
      </header>
      <main className="shell__main" id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="shell__footer">
        <p className="footer-note">{FOOTER_NOTE}</p>
      </footer>
    </div>
  );
}
