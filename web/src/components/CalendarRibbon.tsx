/**
 * The timeline as a calendar ribbon: a strip of tear-off days from the first checked event's month
 * to the last checked event. Days with an event are inked and carry their exhibit's sticker on a
 * pin, at one of three heights by turn so close dates never collide. A highlighter edge runs
 * along the span from the first event to the last, as yellow always marks dates. Then a dotted
 * break and the hearing day's leaf. On a laptop the whole ribbon fits its own width. Under 600px
 * the months stack, one whole month a row, so nothing scrolls sideways and no row stops short; a
 * hearing in the last event's month or the next one ends its row, outlined, with the leaf beside
 * it, and a later one sits after the break. It works nothing out from the dates ("42 days without
 * heat" and the like): only the days the person checked. Decorative: the list of events beside it
 * says the same in words.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { TimelineEvent } from "../../../api/contract";
import { Stub } from "./casebits";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_MS = 86_400_000;
/** Under this width the months stack instead of sharing one row. */
const NARROW = 600;
/** A stacked row's sides: its padding, the month's own, and room for the last day's number. */
const STACKED_SIDES = 46;
/** The hearing leaf at the end of its month's row, with the space before it. */
const INLINE_LEAF = 62;
/** A stacked row's top padding, by how many pin heights it uses: none, one, two or three. */
const RISE = [14, 38, 60, 82];
/** Days numbered in a stacked row, a week apart, besides each event's, the hearing's and the row's last. */
const WEEKLY = [1, 8, 15, 22, 29];

type RibbonDay = {
  date: string;
  day: number;
  weekend: boolean;
  inSpan: boolean;
  /** Its number shows under it. */
  label: boolean;
  hearing: boolean;
  event?: { exhibit?: number; height: 0 | 1 | 2 };
};
export type RibbonMonth = {
  name: string;
  days: RibbonDay[];
  /** The hearing day ends this row, with its leaf. */
  leaf: boolean;
  /** How many pin heights the row uses, 0 to 3. */
  pins: number;
};

const utc = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
};
const monthOf = (t: number) => {
  const d = new Date(t);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};

/**
 * The ribbon's days, a month at a time. In one row they run from the first checked event's month
 * to the day after the last checked event. Stacked, every month runs to its end; a hearing in the
 * last event's month or the next one ends the rows instead, as their last day.
 */
export function ribbonMonths(events: TimelineEvent[], opts: { stacked?: boolean; hearingDate?: string } = {}): RibbonMonth[] {
  const checked = events.filter((e) => e.approved).sort((a, b) => a.date.localeCompare(b.date));
  if (checked.length === 0) return [];
  const first = utc(checked[0]!.date);
  const last = utc(checked.at(-1)!.date);
  const firstDay = new Date(first);
  const start = Date.UTC(firstDay.getUTCFullYear(), firstDay.getUTCMonth(), 1);
  let end = last + DAY_MS;
  let hearing: number | undefined;
  if (opts.stacked) {
    const lastDay = new Date(last);
    end = Date.UTC(lastDay.getUTCFullYear(), lastDay.getUTCMonth() + 1, 0);
    const h = opts.hearingDate ? utc(opts.hearingDate) : undefined;
    if (h !== undefined && h > last && monthOf(h) - monthOf(last) <= 1) end = hearing = h;
  }
  const byDay = new Map<string, RibbonDay["event"]>();
  // One pin a day; heights take turns, so close dates never collide
  for (const e of checked) {
    if (!byDay.has(e.date)) byDay.set(e.date, { exhibit: e.exhibitNumber, height: (byDay.size % 3) as 0 | 1 | 2 });
  }
  // Each event's day and the hearing's always show their number; a weekly one gives way near them
  const anchors = [...byDay.keys()].map(utc).concat(hearing ?? []);
  const nearAnchor = (t: number) => anchors.some((a) => a !== t && Math.abs(a - t) <= 2 * DAY_MS);
  const months: RibbonMonth[] = [];
  let lastLabel = 0;
  for (let t = start; t <= end; t += DAY_MS) {
    const d = new Date(t);
    const name = `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    if (months.at(-1)?.name !== name) {
      months.push({ name, days: [], leaf: false, pins: 0 });
      lastLabel = -Infinity;
    }
    const month = months.at(-1)!;
    const date = d.toISOString().slice(0, 10);
    const day = d.getUTCDate();
    const event = byDay.get(date);
    const isHearing = t === hearing;
    const rowEnd = t === end || new Date(t + DAY_MS).getUTCDate() === 1;
    const label =
      Boolean(event) ||
      isHearing ||
      (opts.stacked ? (WEEKLY.includes(day) || rowEnd) && !nearAnchor(t) && t - lastLabel >= 2 * DAY_MS : day === 1);
    if (label) lastLabel = t;
    if (event?.exhibit !== undefined) month.pins = Math.max(month.pins, event.height + 1);
    if (isHearing) month.leaf = true;
    const wd = d.getUTCDay();
    month.days.push({ date, day, weekend: wd === 0 || wd === 6, inSpan: t >= first && t <= last, label, hearing: isHearing, event });
  }
  return months;
}

/** About how wide a month's name is under its days ("December 2026" at 14px). */
const nameWidth = (m: RibbonMonth) => m.name.length * 8;

/**
 * How wide each day is, in px, for the ribbon's own width: the widest that fits. On a laptop, up to
 * 24, one row holds every day (a short month is as wide as its name), a little space after each
 * month, the break and the leaf. Under 600px, up to 22, each month's row fits on its own, with the
 * leaf on the row that ends at the hearing.
 */
export function ribbonDayWidth(width: number, months: RibbonMonth[], withLeaf: boolean): number {
  if (width < NARROW) {
    for (let day = 22; day > 5; day--) {
      if (months.every((m) => STACKED_SIDES + m.days.length * (day + 1) + (m.leaf ? INLINE_LEAF : 0) <= width)) return day;
    }
    return 5;
  }
  const fixed = 38 + months.length * 8 + (withLeaf ? 38 + 66 : 0);
  for (let day = 24; day > 5; day--) {
    const row = months.reduce((n, m) => n + Math.max(m.days.length * (day + 1), nameWidth(m)), 0);
    if (fixed + row <= width) return day;
  }
  return 5;
}

/** A stacked row's first days lean their stickers right, so the row's left edge doesn't cut them off. */
const pinClass = (height: number, lean: boolean) => `sb-ribbon__pin sb-ribbon__pin--${height}${lean ? " sb-ribbon__pin--lean" : ""}`;

function Month(props: { month: RibbonMonth; leaf?: ReactNode; stacked?: boolean }) {
  return (
    <div className="sb-ribbon__month">
      <div className="sb-ribbon__days">
        {props.month.days.map((d, i) => (
          <span
            key={d.date}
            className={[
              "sb-ribbon__day",
              d.weekend && "sb-ribbon__day--weekend",
              d.event && "sb-ribbon__day--event",
              d.inSpan && "sb-ribbon__day--span",
              d.hearing && "sb-ribbon__day--hearing",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {d.event?.exhibit !== undefined && <span className={pinClass(d.event.height, Boolean(props.stacked) && i < 2)}>Exhibit {d.event.exhibit}</span>}
            {d.label && <span className="sb-ribbon__num">{d.day}</span>}
          </span>
        ))}
        {props.leaf}
      </div>
      <span className="sb-ribbon__name">{props.month.name}</span>
    </div>
  );
}

export function CalendarRibbon(props: { events: TimelineEvent[]; hearingDate?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Fits itself to its own width, and again whenever that changes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const narrow = width < NARROW;
  const months = ribbonMonths(props.events, { stacked: narrow, hearingDate: props.hearingDate });
  const leaf = props.hearingDate ? <Stub date={props.hearingDate} small /> : null;
  const dayWidth = { "--sb-day": `${ribbonDayWidth(width, months, Boolean(leaf))}px` } as CSSProperties;
  return (
    <div className={narrow ? "sb-ribbon sb-ribbon--narrow" : "sb-ribbon"} ref={ref} aria-hidden="true">
      {width > 0 &&
        (narrow ? (
          <>
            {months.map((m) => (
              <div key={m.name} className="sb-ribbon__track" style={{ ...dayWidth, paddingTop: RISE[m.pins] }}>
                <Month month={m} leaf={m.leaf ? leaf : null} stacked />
              </div>
            ))}
            {leaf && !months.some((m) => m.leaf) && (
              <div className="sb-ribbon__end">
                <span className="sb-ribbon__gap" />
                {leaf}
              </div>
            )}
          </>
        ) : (
          <div className="sb-ribbon__track" style={dayWidth}>
            {months.map((m) => (
              <Month key={m.name} month={m} />
            ))}
            {leaf && (
              <>
                <span className="sb-ribbon__gap" />
                {leaf}
              </>
            )}
          </div>
        ))}
    </div>
  );
}
