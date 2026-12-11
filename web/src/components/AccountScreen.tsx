/**
 * The account screens (Sign in, Reset your password, Choose a new password): the title on the cover,
 * then the binder open on two pages, the locked binder and a line about your account on the left,
 * the form on the right. While the form is busy, the lock in the lock line lifts.
 */
import type { ReactNode, SubmitEvent } from "react";
import { AppBar, Masthead } from "./frame";
import { Brand } from "./Layout";
import { Plate } from "./Plate";

/** The lock from the icon set, with its shackle drawn on its own so it can lift while you wait. */
function LockIcon() {
  return (
    <svg
      className="lucide sb-icon sign-in__lock"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x={3} y={11} width={18} height={11} rx={2} ry={2} />
      <path className="sign-in__shackle" d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

export function AccountScreen(props: {
  title: string;
  /** The lock line under the picture: why this screen is here. */
  line: ReactNode;
  busy?: boolean;
  onSubmit?: (e: SubmitEvent<HTMLFormElement>) => void;
  /** The right page: the form, or what happened. */
  children: ReactNode;
}) {
  return (
    <div className={props.busy ? "sign-in binder-screen is-busy" : "sign-in binder-screen"}>
      <Masthead bar={<AppBar brand={<Brand />} />}>
        <h1 className="sb-masthead__title">{props.title}</h1>
      </Masthead>

      {/* One column on a phone; on a laptop, two pages with rings on the spine */}
      <form className="page binder-spread" onSubmit={props.onSubmit} noValidate>
        <div className="binder-spread__page binder-spread__page--left">
          <figure className="sign-in__art" aria-hidden="true">
            <Plate
              src="/art/scenes/binder-lock-1200.webp"
              srcSet="/art/scenes/binder-lock-1200.webp 1200w, /art/scenes/binder-lock-2400.webp 2400w"
              sizes="(min-width: 960px) 560px, 100vw"
              width={1200}
              height={514}
              fetchPriority="high"
              decoding="async"
            />
          </figure>
          <p className="sb-lockline">
            <LockIcon />
            <span>{props.line}</span>
          </p>
        </div>

        <div className="binder-spread__page binder-spread__page--right">{props.children}</div>

        <span className="sb-rings binder-spread__rings" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </form>
    </div>
  );
}
