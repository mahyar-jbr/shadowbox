/** Free legal help: where to get advice Shadowbox can't give, and the crisis line. */
import { ExternalLink, Phone } from "lucide-react";
import { CRISIS_LINE, LEGAL_HELP } from "../../copy";

export function FreeLegalHelp() {
  return (
    <div className="info">
      <h1>Free legal help</h1>
      <p>Shadowbox can't give legal advice. These services can.</p>
      <ul className="help-list">
        {LEGAL_HELP.map((h) => (
          <li key={h.url} className="help-list__item">
            <a className="help-list__name" href={h.url} target="_blank" rel="noreferrer">
              {h.name}
              <ExternalLink />
            </a>
            <span className="help-list__by">{h.by}</span>
            <p className="help-list__what">{h.what}</p>
          </li>
        ))}
      </ul>
      <p>On your hearing day, you can also ask for Tenant Duty Counsel: free legal help at the hearing.</p>
      <div className="notice notice--crisis" role="note">
        <p>{CRISIS_LINE}</p>
        <ul className="notice__links">
          <li>
            <a href="tel:988">
              <Phone />
              Call or text 9-8-8
            </a>
          </li>
          <li>
            <a href="tel:911">
              <Phone />
              Call 9-1-1
            </a>
          </li>
        </ul>
      </div>
    </div>
  );
}
