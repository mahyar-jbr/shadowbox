/** The landing page: what Shadowbox is, the sample case, Start my own, and the three rules. */
import { useEffect } from "react";
import { Link } from "react-router";
import { api } from "../api/client";
import { NeverDo } from "../components/NeverDo";
import { LINE_PRACTICE } from "../copy";

export function Landing() {
  // The backend sleeps when nobody uses it. Wake it now, so the first real call is quick.
  useEffect(() => {
    const controller = new AbortController();
    api("GET /health", { signal: controller.signal }).catch(() => {});
    return () => controller.abort();
  }, []);

  return (
    <div className="landing">
      <h1 className="landing__title">Practice your hearing out loud</h1>
      <p className="landing__lead">
        Rehearse your Landlord and Tenant Board hearing with a practice adjudicator and the other side, built from
        your own evidence.
      </p>
      <p className="landing__line">{LINE_PRACTICE}</p>

      <div className="landing__actions">
        <Link className="button" to="/sample">
          Try the sample case
        </Link>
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

      <section className="landing__rules" aria-labelledby="never-do">
        <NeverDo />
      </section>
    </div>
  );
}
