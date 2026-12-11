/**
 * Sign in, or create an account, with email and password: the title on the cover, then the binder
 * open on two pages, the locked binder and why you need an account on the left, the form on the
 * right. While you sign in, the lock in the lock line lifts. A forgotten password starts over at
 * Reset your password.
 */
import { useState, type SubmitEvent } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router";
import { AuthError, MIN_PASSWORD } from "../auth/authClient";
import { useAuth } from "../auth/AuthContext";
import { MESSAGES } from "../api/client";
import { AccountScreen } from "../components/AccountScreen";
import { Button, ButtonLink } from "../components/Button";
import { TextField } from "../components/fields";
import { Notice } from "../components/notices";
import { usePageTitle } from "../components/newPage";

/** Only paths inside the app, so a link can't send someone elsewhere after sign-in. */
function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/cases";
}

export function SignIn() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  // Choose a new password sends you here once the new one is saved
  const changed = (location.state as { passwordChanged?: boolean } | null)?.passwordChanged === true;
  const [mode, setMode] = useState<"sign-in" | "create">("sign-in");
  usePageTitle(mode === "create" ? "Create an account" : "Sign in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (auth.status === "signed-in") return <Navigate to={next} replace />;
  const creating = mode === "create";

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const found: typeof errors = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) found.email = "Enter your email address.";
    if (!password) found.password = "Enter your password.";
    else if (creating && password.length < MIN_PASSWORD) found.password = "Use at least 8 characters for your password.";
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    setProblem(null);
    try {
      await (creating ? auth.signUp : auth.signIn)(email.trim(), password);
      navigate(next, { replace: true });
    } catch (err) {
      setProblem(err instanceof AuthError ? err.message : MESSAGES.server);
      setBusy(false);
    }
  }

  return (
    <AccountScreen
      title={creating ? "Create an account" : "Sign in"}
      line="Your own cases need an account, so only you can see them. We use your email only to sign you in."
      busy={busy}
      onSubmit={submit}
    >
      {changed && !creating && (
        <Notice kind="done">
          <p>Your password has been changed. Sign in with your new password.</p>
        </Notice>
      )}

      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.email}
      />

      <TextField
        label="Password"
        hint={creating ? "At least 8 characters." : undefined}
        type="password"
        autoComplete={creating ? "new-password" : "current-password"}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
      />

      {!creating && (
        <ButtonLink variant="quiet" className="sb-btn--inline sign-in__forgot" to="/forgot-password">
          Forgot your password?
        </ButtonLink>
      )}

      {problem && (
        <Notice kind="error">
          <p>{problem}</p>
        </Notice>
      )}

      <Button type="submit" size="lg" full loading={busy}>
        {busy ? (creating ? "Creating your account…" : "Signing in…") : creating ? "Create account" : "Sign in"}
      </Button>

      <p className="sign-in__switch">
        {creating ? "Have an account? " : "New here? "}
        <Button
          variant="quiet"
          className="sb-btn--inline"
          onClick={() => {
            setMode(creating ? "sign-in" : "create");
            setErrors({});
            setProblem(null);
          }}
        >
          {creating ? "Sign in" : "Create an account"}
        </Button>
      </p>

      {!creating && (
        <>
          <p className="sb-divider">Just looking?</p>
          <ButtonLink variant="secondary" full to="/sample" viewTransition>
            Try the sample case
          </ButtonLink>
        </>
      )}
    </AccountScreen>
  );
}
