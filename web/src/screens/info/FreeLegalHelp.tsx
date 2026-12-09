/** Free legal help: where to get advice Shadowbox can't give, and the crisis line. */
import { ExternalLink, MessageSquare, Phone } from "lucide-react";
import { ButtonAnchor } from "../../components/Button";
import { Notice } from "../../components/notices";
import { CRISIS_LINE, LEGAL_HELP } from "../../copy";

export function FreeLegalHelp() {
  return (
    <div className="info info--help">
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
      <Notice
        kind="crisis"
        role="note"
        actions={
          <>
            <ButtonAnchor variant="secondary" full href="tel:988" icon={<Phone className="sb-icon" />}>
              Call or text 9-8-8
            </ButtonAnchor>
            <ButtonAnchor variant="secondary" full href="sms:988" icon={<MessageSquare className="sb-icon" />}>
              Text 9-8-8
            </ButtonAnchor>
            <ButtonAnchor variant="secondary" full href="tel:911" icon={<Phone className="sb-icon" />}>
              Call 9-1-1
            </ButtonAnchor>
          </>
        }
      >
        <p>{CRISIS_LINE}</p>
      </Notice>
    </div>
  );
}
