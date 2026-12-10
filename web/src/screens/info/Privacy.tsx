/** Privacy: what we keep, where, for how long, and how it's protected. */
import { Link } from "react-router";

export function Privacy() {
  return (
    <div className="info info--sections">
      <h1>Privacy</h1>
      <p>What Shadowbox keeps, where, and for how long.</p>

      <h2>What we keep</h2>
      <dl className="keep-list">
        <div className="keep-list__item">
          <dt>Your files</dt>
          <dd>
            Photos, screenshots and PDFs you upload. Kept in private storage with AWS in the United States for 30 days,
            or until you delete the case.
          </dd>
        </div>
        <div className="keep-list__item">
          <dt>What we read from them</dt>
          <dd>
            The text read from your files, your timeline and your practice answers. Same place, same 30 days, or until
            you delete the case.
          </dd>
        </div>
        <div className="keep-list__item">
          <dt>The sample case</dt>
          <dd>Your practice answers on the sample case are deleted after 24 hours.</dd>
        </div>
        <div className="keep-list__item">
          <dt>Anonymous numbers</dt>
          <dd>
            Round numbers, Clarity scores and survey answers, with no name or case attached. We keep these to report
            how well Shadowbox works.
          </dd>
        </div>
      </dl>

      <h2>How we protect it</h2>
      <ul className="rules">
        <li>
          <strong>You agree first.</strong> Before any upload, Shadowbox explains all of this and you tick "I
          understand".
        </li>
        <li>
          <strong>Numbers are hidden.</strong> Text that looks like a SIN, a card number or a bank account number is
          replaced with [hidden] before we save it.
        </li>
        <li>
          <strong>Photos are shrunk.</strong> Your browser makes photos smaller before upload, which also removes
          location data.
        </li>
        <li>
          <strong>A later hearing?</strong> If your hearing is after the delete date, you can choose once to keep your
          case until the day after the hearing, 60 days at most.
        </li>
        <li>
          <strong>Your voice.</strong> When your browser supports it, your speech is turned into text on your device.
          Otherwise your browser's speech service may process it. You can always type instead.
        </li>
        <li>
          <strong>Delete my case</strong> removes your files and everything saved about the case right away.
        </li>
        <li>
          <strong>No transcripts in our logs.</strong> We log timings and counts, never what you say or write.
        </li>
        <li>
          <strong>The AI.</strong> Shadowbox's AI is Claude, made by Anthropic. To read your files and run your
          practice, we send them and your answers to Anthropic, which processes them in the United States. Anthropic
          says it doesn't keep them after it answers, unless its safety checks flag something, and doesn't use them to
          train its AI.
        </li>
      </ul>
      <p>
        Questions about your case itself? See <Link to="/free-legal-help">free legal help</Link>.
      </p>
    </div>
  );
}
