/** The landing page: what Shadowbox is, the sample case, and Start my own. */
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ApiRequestError, MESSAGES, api, ensureGuest } from "../api/client";
import { LINE_PRACTICE } from "../copy";

export function Landing() {
  const navigate = useNavigate();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The backend sleeps when nobody uses it. Wake it now, so the first real call is quick.
  useEffect(() => {
    const controller = new AbortController();
    api("GET /health", { signal: controller.signal }).catch(() => {});
    return () => controller.abort();
  }, []);

  async function openSample() {
    setOpening(true);
    setError(null);
    try {
      const guest = await ensureGuest();
      navigate(`/cases/${guest.sampleCaseId}`);
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : MESSAGES.server);
      setOpening(false);
    }
  }

  return (
    <div className="landing">
      <h1 className="landing__title">Practice your hearing out loud</h1>
      <p className="landing__lead">
        Rehearse your Landlord and Tenant Board hearing with a practice adjudicator and the other side, built from
        your own evidence.
      </p>
      <p className="landing__line">{LINE_PRACTICE}</p>

      {error && (
        <div className="notice notice--error" role="alert">
          <p className="notice__title">The sample case didn't open</p>
          <p>{error}</p>
        </div>
      )}

      <div className="landing__actions">
        <button className="button" type="button" onClick={openSample} disabled={opening} aria-busy={opening}>
          {opening ? "Opening the sample case" : "Try the sample case"}
        </button>
        <p className="landing__hint">No account needed.</p>
        <Link className="button button--secondary" to="/cases">
          Start my own
        </Link>
      </div>

      <figure className="landing__example">
        <div className="turn turn--adjudicator">
          <p className="turn__speaker">Adjudicator</p>
          <p className="turn__text">When did you first tell the landlord about the problem, and how?</p>
        </div>
        <div className="turn turn--user">
          <p className="turn__speaker">You</p>
          <p className="turn__text">
            I texted the property manager on <span className="date-mark">November 3</span>. That's{" "}
            <span className="exhibit-tab">Exhibit 1</span>.
          </p>
        </div>
        <figcaption className="landing__caption">From the sample case. The people and places are made up.</figcaption>
      </figure>
    </div>
  );
}
