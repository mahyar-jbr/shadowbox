/**
 * A painted scene with a lamplit copy for the night (SB-73): the Day picture by day, the night one at
 * night. While the page follows the device, and in the landing's build-time HTML, the browser picks by
 * prefers-color-scheme itself, so a dark phone never shows the Day picture first. `sources` are the
 * picture's own art-directed sources (a wide picture from some width up).
 */
import type { ImgHTMLAttributes, SourceHTMLAttributes } from "react";
import { nightPlate, usePlates } from "../lib/theme";

type Source = Omit<SourceHTMLAttributes<HTMLSourceElement>, "srcSet"> & { srcSet: string };

const DARK = "(prefers-color-scheme: dark)";

export function Plate(props: ImgHTMLAttributes<HTMLImageElement> & { src: string; sources?: Source[] }) {
  const { sources = [], alt = "", ...img } = props;
  const plates = usePlates();
  const pick = (set: string) => (plates === "night" ? nightPlate(set) : set);
  return (
    // A new picture when the choice changes, so the browser picks again
    <picture key={plates} className="sb-scenepic">
      {plates === "device" && (
        <>
          {sources.map((s, i) => (
            <source key={`dark-${i}`} {...s} media={s.media ? `${DARK} and ${s.media}` : DARK} srcSet={nightPlate(s.srcSet)} />
          ))}
          <source media={DARK} srcSet={nightPlate(img.srcSet ?? img.src)} sizes={img.sizes} />
        </>
      )}
      {sources.map((s, i) => (
        <source key={i} {...s} srcSet={pick(s.srcSet)} />
      ))}
      <img {...img} alt={alt} src={pick(img.src)} srcSet={img.srcSet && pick(img.srcSet)} />
    </picture>
  );
}
