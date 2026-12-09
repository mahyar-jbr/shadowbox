/**
 * The case's own pieces: the calendar leaf for the hearing day, the case header on a
 * case's cover, and the rows on My cases.
 */
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import type { Exhibit } from "../../../api/contract";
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

/**
 * A file drawn as what it is: a page of a PDF, or a photo. With `src`, the file's own picture; if
 * that doesn't load, the drawing. Decorative either way: the row's title names the file.
 */
export function Doc(props: { kind: "pdf" | "photo" | "screenshot"; src?: string }) {
  const [broken, setBroken] = useState(false);
  const picture = props.src && !broken;
  return (
    <span className={`sb-doc sb-doc--${props.kind}${picture ? " sb-doc--picture" : ""}`} aria-hidden="true">
      <span className="sb-doc__page">
        {picture ? (
          <img src={props.src} alt="" decoding="async" loading="lazy" onError={() => setBroken(true)} />
        ) : (
        <svg className="sb-doc__art" viewBox="0 0 40 52" focusable="false">
          {props.kind === "pdf" && (
            <>
              <path className="sb-doc__ink" d="M7 9h17" />
              <path className="sb-doc__line" d="M7 16h26M7 21h26M7 26h26M7 31h19M7 38h26M7 43h12" />
            </>
          )}
          {props.kind === "screenshot" && (
            <>
              <rect className="sb-doc__bubble" x={6} y={10} width={20} height={8} rx={4} />
              <rect className="sb-doc__bubble sb-doc__bubble--me" x={14} y={22} width={20} height={8} rx={4} />
              <rect className="sb-doc__bubble" x={6} y={34} width={15} height={8} rx={4} />
            </>
          )}
          {props.kind === "photo" && (
            <>
              <circle className="sb-doc__sun" cx={27} cy={17} r={4} />
              <path className="sb-doc__hill" d="M4 42l11-14 8 9 5-5 8 10z" />
            </>
          )}
        </svg>
        )}
      </span>
    </span>
  );
}

/** What a file looks like from its name or link: a PDF, or an image drawn as a photo. */
export function docKind(nameOrUrl: string | undefined): "pdf" | "photo" {
  return /\.pdf(\?|$)/i.test(nameOrUrl ?? "") ? "pdf" : nameOrUrl && /\.(jpe?g|png|webp|heic|gif)(\?|$)/i.test(nameOrUrl) ? "photo" : "pdf";
}

/**
 * The sample case's files ship with a thumbnail each (scripts/sample-thumbs.mjs): the picture for a
 * file at `/sample/...`. Files people upload have signed links and keep the drawing.
 */
export function sampleThumb(fileUrl: string | undefined): string | undefined {
  const name = /^\/sample\/(exhibit-\d+)\.(png|jpe?g|pdf)$/i.exec(fileUrl ?? "")?.[1];
  return name ? `/sample/thumbs/${name}.webp` : undefined;
}

/** How an exhibit is drawn: its kind, and its own picture when it has one. */
export function exhibitLook(x: Pick<Exhibit, "fileUrl" | "title">) {
  return { kind: docKind(x.fileUrl ?? x.title), thumb: sampleThumb(x.fileUrl) };
}

/** One file in the evidence: the document, its sticker, its status in words, its title and details, and a fix when it failed. */
export function ExhibitItem(props: {
  number?: number;
  kind: "pdf" | "photo" | "screenshot";
  /** The file's own picture, if it has one. */
  thumb?: string;
  title: string;
  meta?: ReactNode;
  status: { tone: "neutral" | "working" | "done" | "alert"; text: string };
  /** For a failed file: why, and the button that fixes it. */
  failed?: { text: string; action: ReactNode };
  children?: ReactNode;
  fresh?: boolean;
}) {
  return (
    <li className={["sb-file", props.failed && "sb-file--failed", props.fresh && "sb-file--fresh"].filter(Boolean).join(" ")}>
      <Doc kind={props.kind} src={props.thumb} />
      <div className="sb-file__body">
        <div className="sb-file__top">
          {props.number !== undefined && <span className="exhibit-tab">Exhibit {props.number}</span>}
          <StatusChip tone={props.status.tone}>{props.status.text}</StatusChip>
        </div>
        <p className="sb-file__title">{props.title}</p>
        {props.meta && <p className="sb-file__meta">{props.meta}</p>}
        {props.children}
        {props.failed && (
          <div className="sb-file__actions">
            <p className="sb-file__meta">{props.failed.text}</p>
            {props.failed.action}
          </div>
        )}
      </div>
    </li>
  );
}

/** The ruled card holding a case's files. */
export function ExhibitList(props: { label?: string; children: ReactNode }) {
  return (
    <ul className="sb-files" aria-label={props.label ?? "Your evidence"}>
      {props.children}
    </ul>
  );
}
