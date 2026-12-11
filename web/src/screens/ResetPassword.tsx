/**
 * Choose a new password: where the reset email's link opens. The link carries a one-time token, which
 * the page takes out of the address bar at once, so it doesn't stay in the browser's history. Once the
 * new password is saved, every session has ended, and Sign in opens with a note to use it. A link that
 * has expired or was used already offers a new one.
 */
import { useEffect, useState, type SubmitEvent } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { AuthError, LINK_DEAD, MIN_PASSWORD, ResetLinkError } from "../auth/authClient";
import { useAuth } from "../auth/AuthContext";
import { MESSAGES } from "../api/client";
import { AccountScreen } from "../components/AccountScreen";
import { Button, ButtonLink } from "../components/Button";
import { TextField } from "../components/fields";
import { Notice } from "../components/notices";
import { usePageTitle } from "../components/newPage";

export function ResetPassword() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  usePageTitle("Choose a new password");
  // From the link the first time; from this page's history entry after that, as on a reload
  const [token] = useState(() => params.get("token") ?? (location.state as { token?: string } | null)?.token ?? "");
  // The backend sends a link it can't use back with an error in place of a token
  const [dead, setDead] = useState(() => !token || params.has("error"));
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (params.has("token") || params.has("error")) navigate(location.pathname, { replace: true, state: token ? { token } : null });
  }, [params, navigate, location.pathname, token]);

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) {
      setError("Use at least 8 characters for your password.");
      return;
    }
    setError(undefined);
    setBusy(true);
    setProblem(null);
    try {
      await auth.resetPassword(token, password);
      navigate("/sign-in", { replace: true, state: { passwordChanged: true } });
    } catch (err) {
      if (err instanceof ResetLinkError) setDead(true);
      else setProblem(err instanceof AuthError ? err.message : MESSAGES.server);
      setBusy(false);
    }
  }

  return (
    <AccountScreen
      title="Choose a new password"
      line="Your own cases need an account, so only you can see them. We use your email only to sign you in."
      busy={busy}
      onSubmit={dead ? undefined : submit}
    >
      {dead ? (
        <>
          <Notice kind="error">
            <p>{LINK_DEAD}</p>
          </Notice>
          <ButtonLink variant="primary" size="lg" full to="/forgot-password">
            Get a new link
          </ButtonLink>
        </>
      ) : (
        <>
          <TextField
            label="New password"
            hint="At least 8 characters."
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={error}
          />

          {problem && (
            <Notice kind="error">
              <p>{problem}</p>
            </Notice>
          )}

          <Button type="submit" size="lg" full loading={busy}>
            {busy ? "Saving…" : "Save new password"}
          </Button>
        </>
      )}
    </AccountScreen>
  );
}
