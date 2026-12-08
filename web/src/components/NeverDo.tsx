/** The three rules, as "What Shadowbox will never do": on the landing page and How it works. */
import { Link } from "react-router";

/** The heading and list. The caller labels its section with the heading's id, `never-do`. */
export function NeverDo() {
  return (
    <>
      <h2 id="never-do">What Shadowbox will never do</h2>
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
    </>
  );
}
