/**
 * Reset your password: the email you sign in with, then a link to choose a new password. The answer
 * is the same whether or not there's an account for that email, so the page never tells anyone who
 * has one.
 */
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { AuthError } from "../auth/authClient";
import { useAuth } from "../auth/AuthContext";
import { MESSAGES } from "../api/client";
import { AccountScreen } from "../components/AccountScreen";
import { Button, ButtonLink } from "../components/Button";
import { TextField } from "../components/fields";
import { Notice } from "../components/notices";
import { usePageTitle } from "../components/newPage";

export function ForgotPassword() {
  const auth = useAuth();
  usePageTitle("Reset your password");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const sent = useRef<HTMLElement>(null);

  // The form goes away once the link is asked for, so focus moves to what happened
  useEffect(() => {
    if (sentTo) sent.current?.focus();
  }, [sentTo]);

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError("Enter your email address.");
      return;
    }
    setError(undefined);
    setBusy(true);
    setProblem(null);
    try {
      await auth.requestReset(address);
      setSentTo(address);
    } catch (err) {
      setProblem(err instanceof AuthError ? err.message : MESSAGES.server);
    }
    setBusy(false);
  }

  return (
    <AccountScreen
      title="Reset your password"
      line="Enter the email you use to sign in. We'll send you a link to choose a new password."
      busy={busy}
      onSubmit={sentTo ? undefined : submit}
    >
      {sentTo ? (
        <>
          <Notice kind="done" title="Check your email" ref={sent} focusable>
            <p>
              If there's an account for {sentTo}, a link to reset your password is on its way. It can take a few minutes, so check your spam
              folder too.
            </p>
          </Notice>
          <ButtonLink variant="secondary" full to="/sign-in">
            Back to sign in
          </ButtonLink>
        </>
      ) : (
        <>
          <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error} />

          {problem && (
            <Notice kind="error">
              <p>{problem}</p>
            </Notice>
          )}

          <Button type="submit" size="lg" full loading={busy}>
            {busy ? "Sending…" : "Send the link"}
          </Button>

          <ButtonLink variant="quiet" className="sb-btn--inline sign-in__back" to="/sign-in">
            Back to sign in
          </ButtonLink>
        </>
      )}
    </AccountScreen>
  );
}
