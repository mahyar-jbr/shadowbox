/** /sample: opens the fictional sample case with no account, so the landing page and the submission can link to it. */
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ApiRequestError, MESSAGES, ensureGuest } from "../api/client";

/** Makes or reuses a guest, then goes to its copy of the sample case. */
export function OpenSample() {
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    ensureGuest()
      .then((guest) => {
        if (live) navigate(`/cases/${guest.sampleCaseId}`, { replace: true });
      })
      .catch((e: unknown) => {
        if (live) setError(e instanceof ApiRequestError ? e.message : MESSAGES.server);
      });
    return () => {
      live = false;
    };
  }, [attempt, navigate]);

  if (!error) {
    return (
      <p className="loading" role="status">
        Opening the sample case
      </p>
    );
  }
  return (
    <div>
      <div className="notice notice--error" role="alert">
        <p className="notice__title">The sample case didn't open</p>
        <p>{error}</p>
        <button
          className="button"
          type="button"
          onClick={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </button>
      </div>
      <p>
        <Link to="/">Go to the start</Link>
      </p>
    </div>
  );
}
