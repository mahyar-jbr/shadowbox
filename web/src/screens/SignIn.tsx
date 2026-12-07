/** Sign in, or create an account, with email and password. */
import { useId, useState, type SubmitEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { AuthError, MIN_PASSWORD } from "../auth/authClient";
import { useAuth } from "../auth/AuthContext";
import { MESSAGES } from "../api/client";

/** Only paths inside the app, so a link can't send someone elsewhere after sign-in. */
function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/cases";
}

export function SignIn() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const id = useId();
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
      <h1>{creating ? "Create an account" : "Sign in"}</h1>
      <p>Your own cases need an account, so only you can see them. We use your email only to sign you in.</p>

      <div className="field">
        <label className="field__label" htmlFor={`${id}-email`}>
          Email
        </label>
        <input
          className="field__input"
          id={`${id}-email`}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? `${id}-email-error` : undefined}
        />
        {errors.email && (
          <p className="field__error" id={`${id}-email-error`}>
            {errors.email}
          </p>
        )}
      </div>

      <div className="field">
        <label className="field__label" htmlFor={`${id}-password`}>
          Password
        </label>
        {creating && (
          <p className="field__hint" id={`${id}-password-hint`}>
            At least 8 characters.
          </p>
        )}
        <input
          className="field__input"
          id={`${id}-password`}
          type="password"
          autoComplete={creating ? "new-password" : "current-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={[creating ? `${id}-password-hint` : "", errors.password ? `${id}-password-error` : ""].filter(Boolean).join(" ") || undefined}
        />
        {errors.password && (
          <p className="field__error" id={`${id}-password-error`}>
            {errors.password}
          </p>
        )}
      </div>

      {problem && (
        <div className="notice notice--error" role="alert">
          <p>{problem}</p>
        </div>
      )}

      <button className="button" type="submit" disabled={busy}>
        {busy ? (creating ? "Creating your account" : "Signing in") : creating ? "Create account" : "Sign in"}
      </button>

      <p>
        {creating ? "Have an account? " : "New here? "}
        <button
          className="link-button"
          type="button"
          onClick={() => {
            setMode(creating ? "sign-in" : "create");
            setErrors({});
            setProblem(null);
          }}
        >
          {creating ? "Sign in" : "Create an account"}
        </button>
      </p>
      <p>
        Just looking? <Link to="/">Try the sample case</Link> with no account.
      </p>
    </form>
  );
}
