/** The frame around every screen: skip link, the app bar, the screen, and the footer. */
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { useAuth } from "../auth/AuthContext";
import { Button, ButtonLink } from "./Button";
import { AppBar, Footer } from "./frame";

/** The frame around every screen: skip link, the app bar with the account links, the screen, and the footer. */
export function Layout() {
  const auth = useAuth();
  const navigate = useNavigate();
  const onSignIn = useLocation().pathname === "/sign-in";
  let account = null;
  if (auth.status === "signed-in") {
    account = (
      <nav className="shell__account" aria-label="Your account">
        <ButtonLink variant="quiet" to="/cases">
          My cases
        </ButtonLink>
        <Button
          variant="quiet"
          onClick={() => {
            // Leave first, so a page that needs sign-in doesn't redirect to the sign-in form.
            navigate("/", { replace: true });
            void auth.signOut();
          }}
        >
          Sign out
        </Button>
      </nav>
    );
  } else if (auth.status === "signed-out" && !onSignIn) {
    account = (
      <nav className="shell__account" aria-label="Your account">
        <ButtonLink variant="quiet" to="/sign-in">
          Sign in
        </ButtonLink>
      </nav>
    );
  }
  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <AppBar
        brand={
          <Link className="sb-appbar__brand" to="/">
            Shadowbox
          </Link>
        }
        actions={account}
      />
      <main className="shell__main" id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
