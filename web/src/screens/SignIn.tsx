/**
 * Sign in, or create an account, with email and password: the title on the cover, then the binder
 * open on two pages, the locked binder and why you need an account on the left, the form on the
 * right. While you sign in, the lock in the lock line lifts.
 */
import { useState, type SubmitEvent } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { AuthError, MIN_PASSWORD } from "../auth/authClient";
import { useAuth } from "../auth/AuthContext";
import { MESSAGES } from "../api/client";
import { Button, ButtonLink } from "../components/Button";
import { TextField } from "../components/fields";
import { AppBar, Masthead } from "../components/frame";
import { Brand } from "../components/Layout";
import { Notice } from "../components/notices";
import { usePageTitle } from "../components/newPage";

/** Only paths inside the app, so a link can't send someone elsewhere after sign-in. */
function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/cases";
}

/** The lock from the icon set, with its shackle drawn on its own so it can lift while you sign in. */
function LockIcon() {
  return (
    <svg
      className="lucide sb-icon sign-in__lock"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x={3} y={11} width={18} height={11} rx={2} ry={2} />
      <path className="sign-in__shackle" d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

export function SignIn() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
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
    <div className={busy ? "sign-in binder-screen is-busy" : "sign-in binder-screen"}>
      <Masthead bar={<AppBar brand={<Brand />} />}>
        <h1 className="sb-masthead__title">{creating ? "Create an account" : "Sign in"}</h1>
      </Masthead>

      {/* One column on a phone; on a laptop, two pages with rings on the spine */}
      <form className="page binder-spread" onSubmit={submit} noValidate>
        <div className="binder-spread__page binder-spread__page--left">
          <figure className="sign-in__art" aria-hidden="true">
            <img
              src="/art/scenes/binder-lock-1200.webp"
              srcSet="/art/scenes/binder-lock-1200.webp 1200w, /art/scenes/binder-lock-2400.webp 2400w"
              sizes="(min-width: 960px) 560px, 100vw"
              alt=""
              width={1200}
              height={514}
              fetchPriority="high"
              decoding="async"
            />
          </figure>
          <p className="sb-lockline">
            <LockIcon />
            <span>Your own cases need an account, so only you can see them. We use your email only to sign you in.</span>
          </p>
        </div>

        <div className="binder-spread__page binder-spread__page--right">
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
        </div>

        <span className="sb-rings binder-spread__rings" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </form>
    </div>
  );
}
