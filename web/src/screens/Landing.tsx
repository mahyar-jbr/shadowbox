/**
 * The landing page: the cover with the one headline and the two ways in, a practice round
 * pulled half out of it (beside the headline on a laptop), how it works in four steps, the
 * lines we hold, a second cover with the founding line and the people it's for, and where to
 * find free legal help.
 */
import { useEffect } from "react";
import { api } from "../api/client";
import { ButtonLink } from "../components/Button";
import { AppBar, Masthead } from "../components/frame";
import { AccountLinks, Brand } from "../components/Layout";
import { Notice } from "../components/notices";
import { HearingRoom, Turn as TurnEntry } from "../components/round";

/** The free services named on the landing page, at the addresses we've checked. */
const HELP_LINKS = [
  { label: "Tenant Duty Counsel on your hearing day", href: "https://tribunalsontario.ca/en/supports-and-services/getting-legal-help/" },
  { label: "Find your community legal clinic", href: "https://www.legalaid.on.ca/legal-clinics/" },
  { label: "Steps to Justice", href: "https://stepstojustice.ca/legal-topic/housing-law/" },
];

/** How it works: four steps, each a binder divider with its own drawing. No score number: it would read as a grade. */
const STEPS = [
  { art: "notice", title: "Pick your hearing", text: "Start with LTB Form T6, a tenant's application about repairs. Small Claims comes next." },
  { art: "evidence", title: "Add your evidence", text: "Photos, screenshots of texts, emails and PDFs, up to 10. They're read into a timeline you check and fix." },
  { art: "rehearse", title: "Rehearse out loud", text: "One question at a time, in the real order. Speak, or type if you'd rather. Pause whenever you need to." },
  {
    art: "clarity",
    title: "See how clearly you spoke",
    text: "Your Clarity score checks dates, exhibits, answers and time. Then take your hearing pack into the real thing.",
  },
];

/** The three lines, each with its drawing. */
const LINES = [
  {
    art: "help",
    title: "Practice, never advice",
    text: "The adjudicator never tells you what to argue or how it will go. Ask, and you get free legal help instead.",
  },
  { art: "ruler", title: "Clarity, not case strength", text: "Your score is about how clearly you spoke. It never judges your case." },
  { art: "private", title: "Private by default", text: "Your files are yours alone, and deleted after 30 days or the moment you tap Delete my case." },
];

/** People practising, and you among them in blue. Decorative. */
const CROWD = ["person-4", "person-1", "person-3", "you", "person-2", "person-5", "person-6"];

/** A drawing from the binder: decorative, since the words beside it say the same. */
function Spot(props: { art: string; className: string }) {
  return <img className={props.className} src={`/art/spots/${props.art}.svg`} alt="" width={240} height={160} loading="lazy" decoding="async" />;
}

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
            <HearingRoom speaking="user" listening />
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
          <ol className="landing-steps">
            {STEPS.map((step, i) => (
              <li key={step.art} className="landing-step">
                <span className="landing-step__tab" aria-hidden="true">
                  {i + 1}
                </span>
                <Spot art={step.art} className="landing-step__art" />
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="page-section" aria-labelledby="lines">
          <h2 id="lines">The lines we hold</h2>
          <div className="landing-lines">
            {LINES.map((line) => (
              <div key={line.art} className="landing-line">
                <Spot art={line.art} className="landing-line__art" />
                <h3>{line.title}</h3>
                <p>{line.text}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <Masthead>
        <div className="ring">
          <div className="crowd" aria-hidden="true">
            {CROWD.map((face) => (
              <img
                key={face}
                className={face === "you" ? "crowd__face crowd__face--you" : "crowd__face"}
                src={`/art/people/${face}.svg`}
                alt=""
                width={72}
                height={72}
                loading="lazy"
                decoding="async"
              />
            ))}
          </div>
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
