/**
 * The guide pages (How it works, Free legal help, Privacy) as illustrated pages: the cover with the
 * title and the lead, a lit picture overlapping its foot (loaded first, never lazily), then a
 * reading column of numbered sections. On a laptop a section's heading sits in the left third and
 * its content in the right two.
 */
import type { ReactNode } from "react";
import { AccountLinks, Brand } from "./Layout";
import { AppBar, Masthead } from "./frame";
import { usePageTitle } from "./newPage";
import { Plate } from "./Plate";

export function GuidePage(props: {
  title: string;
  lead: ReactNode;
  /** The picture's files: `${art}-${small}.webp` and `${art}-${large}.webp`, and where to keep in frame. */
  art: { src: string; small: number; large: number; at?: string };
  children: ReactNode;
}) {
  const { art } = props;
  usePageTitle(props.title); // fixed copy on every guide
  return (
    <div className="guide">
      <Masthead bar={<AppBar brand={<Brand />} actions={<AccountLinks />} />}>
        <h1 className="guide__title">{props.title}</h1>
        <p className="guide__lead">{props.lead}</p>
      </Masthead>
      {/* Decorative: the words carry the page */}
      <figure className="guide__art" aria-hidden="true">
        <Plate
          src={`${art.src}-${art.small}.webp`}
          srcSet={`${art.src}-${art.small}.webp ${art.small}w, ${art.src}-${art.large}.webp ${art.large}w`}
          sizes="(min-width: 960px) 1240px, 100vw"
          fetchPriority="high"
          style={{ objectPosition: art.at ?? "50% 50%" }}
        />
      </figure>
      <div className="guide__body">{props.children}</div>
    </div>
  );
}

/** A numbered section: a small 01 over the heading (for the eye only), then its content. */
export function GuideSection(props: { n?: number; title: string; id?: string; children: ReactNode }) {
  return (
    <section className="guide__sec" aria-labelledby={props.id}>
      <div className="guide__head">
        {props.n !== undefined && (
          <p className="guide__kicker" aria-hidden="true">
            {String(props.n).padStart(2, "0")}
          </p>
        )}
        <h2 id={props.id}>{props.title}</h2>
      </div>
      <div className="guide__content">{props.children}</div>
    </section>
  );
}
