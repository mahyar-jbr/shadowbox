/** The frame around every screen: skip link, header, the screen, and the footer. */
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { useAuth } from "../auth/AuthContext";
import { FOOTER_NOTE } from "../copy";

/** The frame around every screen: skip link, header, the screen, and the footer note. */
export function Layout() {
  const auth = useAuth();
  const navigate = useNavigate();
  const onSignIn = useLocation().pathname === "/sign-in";
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="shell__header">
        <Link className="wordmark" to="/">
          Shadowbox
        </Link>
        {auth.status === "signed-in" ? (
          <nav className="shell__account" aria-label="Your account">
            <Link to="/cases">My cases</Link>
            <button
              className="link-button"
              type="button"
              onClick={() => {
                // Leave first, so a page that needs sign-in doesn't redirect to the sign-in form.
                navigate("/", { replace: true });
                void auth.signOut();
              }}
            >
              Sign out
            </button>
          </nav>
        ) : (
          auth.status === "signed-out" &&
          !onSignIn && (
            <nav className="shell__account" aria-label="Your account">
              <Link to="/sign-in">Sign in</Link>
            </nav>
          )
        )}
      </header>
      <main className="shell__main" id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="shell__footer">
        <nav aria-label="About Shadowbox">
          <ul className="footer-nav">
            <li>
              <Link to="/how-it-works">How it works</Link>
            </li>
            <li>
              <Link to="/free-legal-help">Free legal help</Link>
            </li>
            <li>
              <Link to="/privacy">Privacy</Link>
            </li>
          </ul>
        </nav>
        <p className="footer-note">{FOOTER_NOTE}</p>
      </footer>
    </div>
  );
}
