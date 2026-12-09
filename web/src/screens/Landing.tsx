/**
 * The landing page: the cover with the one headline and the two ways in, a practice round
 * pulled half out of it (beside the headline on a laptop), how it works in four steps, the
 * lines we hold, a second cover with the founding line, and where to find free legal help.
 */
import { useEffect, useRef, useState } from "react";
import { Mic } from "lucide-react";
import { api } from "../api/client";
import { ButtonLink } from "../components/Button";
import { Doc, Stub } from "../components/casebits";
import { AppBar, Masthead } from "../components/frame";
import { AccountLinks, Brand } from "../components/Layout";
import { Notice } from "../components/notices";
import { HearingTable, Turn as TurnEntry } from "../components/round";

/** The free services named on the landing page, at the addresses we've checked. */
const HELP_LINKS = [
  { label: "Tenant Duty Counsel on your hearing day", href: "https://tribunalsontario.ca/en/supports-and-services/getting-legal-help/" },
  { label: "Find your community legal clinic", href: "https://www.legalaid.on.ca/legal-clinics/" },
  { label: "Steps to Justice", href: "https://stepstojustice.ca/legal-topic/housing-law/" },
];

/**
 * True once the element has scrolled into view, so its small objects can play their one-time
 * motion then (the leaf turns, the mic ring breathes, the meter fills). The CSS skips it all
 * for reduced motion, and without JavaScript the objects simply rest in place.
 */
function useSeenOnce<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setSeen(true);
        observer.disconnect();
      },
      { threshold: 0.35 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, seen] as const;
}

export function Landing() {
  const [stepsRef, stepsSeen] = useSeenOnce<HTMLOListElement>();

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
          <h1 className="hero__title">Rehearse your hearing out loud.</h1>
          <p className="hero__lead">
            A practice Landlord and Tenant Board hearing, built from your own evidence. An AI adjudicator asks the questions, the other side
            answers back, and you speak, in the same order as the real thing.
          </p>
          <div className="hero__ctas">
            <ButtonLink size="lg" full to="/sample" viewTransition>
              Try the sample case
            </ButtonLink>
            <ButtonLink variant="secondary" size="lg" full to="/cases" viewTransition>
              Start my own
            </ButtonLink>
          </div>
          <p className="hero__fine">The sample case is made up and needs no account.</p>
        </div>
      </Masthead>

      {/* Beside the headline on a laptop; pulled half out of the cover on a phone. */}
      <figure className="specimen sb-lift" aria-label="What a practice round looks like">
        <div className="specimen__device">
          <div className="specimen__cover">
            <HearingTable speaking="user" listening />
          </div>
          <div className="sb-transcript">
            <TurnEntry speaker="adjudicator" seconds={41} text="When did you first tell the landlord about the problem, and how?" />
            <TurnEntry speaker="user" seconds={47} text="I texted the property manager on November 3. That text is Exhibit 1." fresh />
          </div>
        </div>
      </figure>

      <div className="page page--under">
        <section className="page-section landing-how" aria-labelledby="how">
          <div className="landing-how__head">
            <h2 id="how">How it works</h2>
            <p className="specimen__caption">
              Say a date and it gets highlighted. Name an exhibit and it gets a sticker. They are two of the four things your Clarity score
              counts.
            </p>
          </div>
          <ol ref={stepsRef} className={stepsSeen ? "landing-steps landing-steps--play" : "landing-steps"}>
            <li>
              <div className="landing-steps__art landing-steps__art--leaf" aria-hidden="true">
                <Stub date="2027-01-20" />
              </div>
              <div>
                <h3>
                  <span>1</span>Pick your hearing
                </h3>
                <p>Start with LTB Form T6, a tenant's application about repairs. Small Claims comes next.</p>
              </div>
            </li>
            <li>
              <div className="landing-steps__art" aria-hidden="true">
                <span className="landing-steps__docs">
                  <Doc kind="screenshot" />
                  <Doc kind="pdf" />
                </span>
              </div>
              <div>
                <h3>
                  <span>2</span>Add your evidence
                </h3>
                <p>Photos, screenshots of texts, emails and PDFs, up to 10. They're read into a timeline you check and fix.</p>
              </div>
            </li>
            <li>
              <div className="landing-steps__art" aria-hidden="true">
                <span className="landing-steps__mic">
                  <Mic className="sb-icon" />
                </span>
              </div>
              <div>
                <h3>
                  <span>3</span>Rehearse out loud
                </h3>
                <p>One question at a time, in the real order. Speak, or type if you'd rather. Pause whenever you need to.</p>
              </div>
            </li>
            <li>
              <div className="landing-steps__art" aria-hidden="true">
                <span className="landing-steps__score">
                  72
                  <span className="sb-meter">
                    {[1, 1, 1, 0.6, 0].map((f, i) => (
                      <span key={i} className="sb-meter__cell">
                        <span className="sb-meter__fill" style={{ width: `${f * 100}%` }} />
                      </span>
                    ))}
                  </span>
                </span>
              </div>
              <div>
                <h3>
                  <span>4</span>See how clearly you spoke
                </h3>
                <p>Your Clarity score checks dates, exhibits, answers and time. Then take your hearing pack into the real thing.</p>
              </div>
            </li>
          </ol>
        </section>

        <section className="page-section" aria-labelledby="lines">
          <h2 id="lines">The lines we hold</h2>
          <div className="landing-lines">
            <div>
              <h3>Practice, never advice</h3>
              <p>The adjudicator never tells you what to argue or how it will go. Ask, and you get free legal help instead.</p>
            </div>
            <div>
              <h3>Clarity, not case strength</h3>
              <p>Your score is about how clearly you spoke. It never judges your case.</p>
            </div>
            <div>
              <h3>Private by default</h3>
              <p>Your files are yours alone, and deleted after 30 days or the moment you tap Delete my case.</p>
            </div>
          </div>
        </section>
      </div>

      <Masthead>
        <div className="ring">
          <p className="ring__line">
            Boxers shadowbox before a fight.
            <span>People going to a hearing alone deserve the same.</span>
          </p>
          <ButtonLink size="lg" full to="/sample" viewTransition>
            Try the sample case
          </ButtonLink>
        </div>
      </Masthead>

      <div className="page">
        <Notice kind="help" title="Need advice about your case?" links={HELP_LINKS}>
          <p>Shadowbox is practice. For advice, these services are free.</p>
        </Notice>
      </div>
    </div>
  );
}
