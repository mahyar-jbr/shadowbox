/** Sign in, or create an account, with email and password. */
import { useState, type SubmitEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { AuthError, MIN_PASSWORD } from "../auth/authClient";
import { useAuth } from "../auth/AuthContext";
import { MESSAGES } from "../api/client";
import { Button } from "../components/Button";
import { TextField } from "../components/fields";
import { Notice } from "../components/notices";

/** Only paths inside the app, so a link can't send someone elsewhere after sign-in. */
function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/cases";
}

export function SignIn() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [mode, setMode] = useState<"sign-in" | "create">("sign-in");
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
    <form className="case-form" onSubmit={submit} noValidate>
      {/* On a laptop the why sits on the left and the form on the right; on a phone they run in one column. */}
      <div className="sign-in__intro">
        <h1>{creating ? "Create an account" : "Sign in"}</h1>
        <p>Your own cases need an account, so only you can see them. We use your email only to sign you in.</p>
      </div>

      <div className="sign-in__fields">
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

        {problem && (
          <Notice kind="error">
            <p>{problem}</p>
          </Notice>
        )}

        <Button type="submit" loading={busy}>
          {busy ? (creating ? "Creating your account…" : "Signing in…") : creating ? "Create account" : "Sign in"}
        </Button>

        <p>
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
        <p>
          Just looking? <Link to="/">Try the sample case</Link> with no account.
        </p>
      </div>
    </form>
  );
}
