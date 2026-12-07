/** How it works: the steps, the order of a hearing, and what Shadowbox will never do. */
import { Link } from "react-router";
import { PHASES } from "../../lib/hearing";

const WHO_SPEAKS: Record<string, string> = {
  roll_call: "The adjudicator confirms the file, the address and who is there.",
  procedure: "The adjudicator explains the order and asks if you have questions.",
  applicant_case: "You explain the problem. The adjudicator asks one question at a time.",
  respondent_case: "The landlord's representative gives their side. You can ask them questions.",
  questions: "The adjudicator can ask either side about dates and exhibits.",
  closing: "Each side gives a short summary.",
};

export function HowItWorks() {
  return (
    <div className="info">
      <h1>How Shadowbox works</h1>
      <p>
        Shadowbox helps you practice your Landlord and Tenant Board hearing before the real one. It is a practice tool,
        not legal advice.
      </p>

      <h2>Five steps</h2>
      <ol className="steps">
        <li>
          <strong>Pick a hearing.</strong> Start with the sample case, or your own case about repairs (Form T6).
        </li>
        <li>
          <strong>Add your evidence.</strong> Photos, screenshots of texts, emails and PDFs, up to 10 files. Each file
          becomes a numbered exhibit, and its dates go on your timeline. You check and fix the timeline.
        </li>
        <li>
          <strong>Practice the hearing.</strong> A practice adjudicator and the landlord's side take turns with you, in
          the same order as a real hearing. Type your answers. Speaking out loud is coming soon.
        </li>
        <li>
          <strong>See how clearly you spoke.</strong> Four checks: dates, exhibit numbers, answering the question, and
          time. Coming soon.
        </li>
        <li>
          <strong>Take your hearing pack.</strong> Your timeline, your exhibit list and free legal help links in one PDF.
          Coming soon.
        </li>
      </ol>

      <h2>The order of a practice hearing</h2>
      <ol className="steps">
        {PHASES.map((p) => (
          <li key={p.id}>
            <strong>{p.label}.</strong> {WHO_SPEAKS[p.id]}
          </li>
        ))}
      </ol>
      <p className="info__source">The same order as the Landlord and Tenant Board's public guide to a video hearing.</p>

      <h2>What Shadowbox will never do</h2>
      <ul className="rules">
        <li>
          <strong>Give legal advice.</strong> It won't tell you what evidence to use, what to argue, or whether you will
          win. If you ask, it points you to <Link to="/free-legal-help">free legal help</Link>.
        </li>
        <li>
          <strong>Judge your case.</strong> It looks at how clearly you spoke, not how strong your case is.
        </li>
        <li>
          <strong>Share your files.</strong> Your files are private to you and deleted after 30 days. See{" "}
          <Link to="/privacy">Privacy</Link>.
        </li>
      </ul>
    </div>
  );
}
