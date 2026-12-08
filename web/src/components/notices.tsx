/**
 * Notices (free legal help, the crisis card, errors and calm info notes), status chips,
 * and empty states. Help and crisis cards always carry the guard's fixed copy.
 */
import { useId, type ReactNode, type Ref } from "react";
import { Check, CircleAlert, ExternalLink, HandHelping, Info, LifeBuoy } from "lucide-react";
import { Spinner } from "./Button";

const NOTICE_ICON = { help: HandHelping, crisis: LifeBuoy, error: CircleAlert, info: Info };

export type NoticeLink = { label: string; href: string; /** False for links inside Shadowbox and phone numbers. */ external?: boolean };

/**
 * A card for the moments the hearing steps aside. Crisis and error notices are alerts;
 * help and info are labelled by their title. External links open in a new tab and say so.
 */
export function Notice(props: {
  kind: "help" | "crisis" | "error" | "info";
  title?: ReactNode;
  /** The title's heading level, so it fits the page's outline. Defaults to 2. */
  level?: 2 | 3;
  children?: ReactNode;
  links?: readonly NoticeLink[];
  actions?: ReactNode;
  /** Settles in where it was triggered (a card arriving in the transcript). */
  fresh?: boolean;
  /** Overrides the alert role, for a notice that's on the page from the start. */
  role?: string;
  className?: string;
  /** Lets the page move focus to it, as the crisis card does when it appears. */
  focusable?: boolean;
  ref?: Ref<HTMLElement>;
}) {
  const { ref } = props;
  const titleId = useId();
  const Icon = NOTICE_ICON[props.kind];
  const Title = props.level === 3 ? "h3" : "h2";
  const urgent = props.kind === "crisis" || props.kind === "error";
  return (
    <section
      ref={ref}
      className={["sb-notice", `sb-notice--${props.kind}`, props.fresh && "sb-notice--fresh", props.className].filter(Boolean).join(" ")}
      aria-labelledby={props.title ? titleId : undefined}
      role={props.role ?? (urgent ? "alert" : undefined)}
      tabIndex={props.focusable ? -1 : undefined}
    >
      <Icon className="sb-icon" />
      <div className="sb-notice__body">
        {props.title && (
          <Title id={titleId} className="sb-notice__title">
            {props.title}
          </Title>
        )}
        {props.children && <div className="sb-notice__text">{props.children}</div>}
        {props.links && props.links.length > 0 && (
          <ul className="sb-notice__links">
            {props.links.map((l) => {
              const external = l.external !== false;
              return (
                <li key={l.href}>
                  <a href={l.href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                    {l.label}
                    {external && (
                      <>
                        <ExternalLink className="sb-icon" />
                        <span className="sb-visually-hidden"> (opens in a new tab)</span>
                      </>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        )}
        {props.actions && <div className="sb-notice__actions">{props.actions}</div>}
      </div>
    </section>
  );
}

/** One to three words saying what state something is in. Every tone but neutral has an icon. */
export function StatusChip(props: { tone?: "neutral" | "working" | "done" | "alert" | "you"; children: ReactNode }) {
  const tone = props.tone ?? "neutral";
  return (
    <span className={`sb-chip sb-chip--${tone}`}>
      {tone === "working" && <Spinner small />}
      {tone === "done" && <Check className="sb-icon" />}
      {tone === "alert" && <CircleAlert className="sb-icon" />}
      {props.children}
    </span>
  );
}

/** What a place is for before anything is in it, and the one action that fills it. */
export function EmptyState(props: { icon: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode; level?: 2 | 3 }) {
  const Title = props.level === 3 ? "h3" : "h2";
  return (
    <div className="sb-empty">
      <span className="sb-empty__icon" aria-hidden="true">
        {props.icon}
      </span>
      <Title className="sb-empty__title">{props.title}</Title>
      {props.children && <div className="sb-empty__text">{props.children}</div>}
      {props.action && <div className="sb-empty__action">{props.action}</div>}
    </div>
  );
}
