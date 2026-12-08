/** The landing page: the cover with the headline and the two ways in, a practice round pulled half out of it, and the three rules. */
import { useEffect } from "react";
import { api } from "../api/client";
import { ButtonLink } from "../components/Button";
import { AppBar, Masthead } from "../components/frame";
import { AccountLinks, Brand } from "../components/Layout";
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
      <Masthead deep bar={<AppBar brand={<Brand />} actions={<AccountLinks />} />}>
        <div className="hero">
          <h1 className="hero__title">Practice your hearing out loud</h1>
          <p className="hero__lead">
            Rehearse your Landlord and Tenant Board hearing with a practice adjudicator and the other side, built from
            your own evidence.
          </p>
          <p className="hero__line">{LINE_PRACTICE}</p>
          <div className="hero__ctas">
            <ButtonLink size="lg" full to="/sample" viewTransition>
              Try the sample case
            </ButtonLink>
            <p className="hero__fine">No account needed.</p>
            <ButtonLink variant="secondary" size="lg" full to="/cases" viewTransition>
              Start my own
            </ButtonLink>
          </div>
        </div>
      </Masthead>

      <div className="page page--under">
        <figure className="specimen sb-lift">
          <div className="specimen__device">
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
          </div>
          <figcaption className="specimen__caption">From the sample case. The people and places are made up.</figcaption>
        </figure>

        <section className="page-section" aria-labelledby="never-do">
          <NeverDo />
        </section>
      </div>
    </div>
  );
}
