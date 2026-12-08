/**
 * The case's own pieces: the calendar leaf for the hearing day, the case header on a
 * case's cover, and the rows on My cases.
 */
import type { ReactNode } from "react";
import { Link } from "react-router";
import { ChevronRight } from "lucide-react";
import { hearingLine, leafParts } from "../lib/dates";
import { markMove } from "../lib/nav";
import { StatusChip } from "./notices";

/** A tear-off calendar leaf for the hearing day. Hidden from screen readers; the date line carries the meaning. */
export function Stub(props: { date: string; small?: boolean }) {
  const leaf = leafParts(props.date);
  return (
    <span className={props.small ? "sb-stub sb-stub--sm" : "sb-stub"} aria-hidden="true">
      <span className="sb-stub__month">{leaf.month}</span>
      <span className="sb-stub__day">{leaf.date}</span>
      {!props.small && <span className="sb-stub__dow">{leaf.weekday}</span>}
    </span>
  );
}

/** The body of a case's cover: what kind of case, its name (the page's h1), the hearing line, and the leaf. */
export function CaseHeader(props: { kind: ReactNode; title: string; hearingDate?: string; today: string }) {
  const line = props.hearingDate ? hearingLine(props.hearingDate, props.today) : null;
  return (
    <div className="sb-casehead">
      <div className="sb-casehead__text">
        <p className="sb-casehead__kind">{props.kind}</p>
        <h1 className="sb-casehead__title">{props.title}</h1>
        {line && props.hearingDate && (
          <p className="sb-casehead__date">
            <span>
              {line.lead}
              <time dateTime={props.hearingDate}>{line.when}</time>
            </span>
            {line.chip && <StatusChip>{line.chip}</StatusChip>}
          </p>
        )}
      </div>
      {props.hearingDate && <Stub date={props.hearingDate} />}
    </div>
  );
}

/** One case on My cases. The whole row is one link; the chevron is hidden from screen readers. */
export function CaseRow(props: { to: string; title: string; hearingDate?: string; today: string; rounds: number; lastClarity?: number; sample?: boolean }) {
  const line = props.hearingDate ? hearingLine(props.hearingDate, props.today, true) : null;
  const practice = props.rounds
    ? `${props.rounds} ${props.rounds === 1 ? "round" : "rounds"}${props.lastClarity !== undefined ? `, latest Clarity ${props.lastClarity}` : ""}`
    : "No rounds yet";
  return (
    <li className="sb-caserow">
      <Link className="sb-caserow__link" to={props.to} viewTransition onClick={() => markMove("forward")}>
        {props.hearingDate ? <Stub date={props.hearingDate} small /> : <span className="sb-stub sb-stub--sm sb-stub--blank" aria-hidden="true" />}
        <span className="sb-caserow__body">
          <span className="sb-caserow__title">
            {props.title}
            {props.sample && <StatusChip>Sample</StatusChip>}
          </span>
          {line && (
            <span className="sb-caserow__meta">
              {line.text}
              {line.chip && (
                <>
                  , <span className="sb-nowrap">{line.chip}</span>
                </>
              )}
            </span>
          )}
          <span className="sb-caserow__meta">{practice}</span>
        </span>
        <ChevronRight className="sb-icon" />
      </Link>
    </li>
  );
}

/** The ruled card holding the case rows. */
export function CaseList(props: { children: ReactNode }) {
  return (
    <ul className="sb-cases" aria-label="My cases">
      {props.children}
    </ul>
  );
}
