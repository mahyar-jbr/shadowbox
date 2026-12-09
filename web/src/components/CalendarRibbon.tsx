/**
 * The timeline as a calendar ribbon: a strip of tear-off days from the first checked event's month
 * to the last checked event. Days with an event are inked and carry their exhibit's sticker on a
 * pin, at one of three heights by turn so close dates never collide. A highlighter edge runs
 * along the span from the first event to the last, as yellow always marks dates. Then a dotted
 * break and the hearing day's leaf. On a laptop the whole ribbon fits its own width; under 600px
 * the months stack, one row each, so nothing scrolls sideways. It works nothing out from the dates
 * ("42 days without heat" and the like): only the days the person checked. Decorative: the list
 * of events beside it says the same in words.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { TimelineEvent } from "../../../api/contract";
import { Stub } from "./casebits";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_MS = 86_400_000;
/** Under this width the months stack instead of sharing one row. */
const NARROW = 600;

type RibbonDay = { date: string; day: number; weekend: boolean; inSpan: boolean; event?: { exhibit?: number; height: 0 | 1 | 2 } };
export type RibbonMonth = { name: string; days: RibbonDay[] };

const utc = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
};

/** Every day from the first checked event's month to the day after the last checked event. */
export function ribbonMonths(events: TimelineEvent[]): RibbonMonth[] {
  const checked = events.filter((e) => e.approved).sort((a, b) => a.date.localeCompare(b.date));
  if (checked.length === 0) return [];
  const first = utc(checked[0]!.date);
  const last = utc(checked.at(-1)!.date);
  const firstDay = new Date(first);
  const start = Date.UTC(firstDay.getUTCFullYear(), firstDay.getUTCMonth(), 1);
  const byDay = new Map<string, RibbonDay["event"]>();
  // One pin a day; heights take turns, so close dates never collide
  for (const e of checked) {
    if (!byDay.has(e.date)) byDay.set(e.date, { exhibit: e.exhibitNumber, height: (byDay.size % 3) as 0 | 1 | 2 });
  }
  const months: RibbonMonth[] = [];
  for (let t = start; t <= last + DAY_MS; t += DAY_MS) {
    const d = new Date(t);
    const name = `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    if (months.at(-1)?.name !== name) months.push({ name, days: [] });
    const date = d.toISOString().slice(0, 10);
    const wd = d.getUTCDay();
    months.at(-1)!.days.push({ date, day: d.getUTCDate(), weekend: wd === 0 || wd === 6, inSpan: t >= first && t <= last, event: byDay.get(date) });
  }
  return months;
}

/** About how wide a month's name is under its days ("December 2026" at 14px). */
const nameWidth = (m: RibbonMonth) => m.name.length * 8;

/**
 * How wide each day is, in px, for the ribbon's own width: the widest, up to 24, that fits. On a
 * laptop one row holds every day (a short month is as wide as its name), a little space after each
 * month, the break and the leaf; under 600px each month has a row of its own.
 */
export function ribbonDayWidth(width: number, months: RibbonMonth[], withLeaf: boolean): number {
  if (width < NARROW) return Math.max(5, Math.min(22, Math.floor((width - 46) / 31) - 1));
  const fixed = 38 + months.length * 8 + (withLeaf ? 38 + 66 : 0);
  for (let day = 24; day > 5; day--) {
    const row = months.reduce((n, m) => n + Math.max(m.days.length * (day + 1), nameWidth(m)), 0);
    if (fixed + row <= width) return day;
  }
  return 5;
}

function Month(props: { month: RibbonMonth }) {
  return (
    <div className="sb-ribbon__month">
      <div className="sb-ribbon__days">
        {props.month.days.map((d) => (
          <span
            key={d.date}
            className={["sb-ribbon__day", d.weekend && "sb-ribbon__day--weekend", d.event && "sb-ribbon__day--event", d.inSpan && "sb-ribbon__day--span"]
              .filter(Boolean)
              .join(" ")}
          >
            {d.event?.exhibit !== undefined && <span className={`sb-ribbon__pin sb-ribbon__pin--${d.event.height}`}>Exhibit {d.event.exhibit}</span>}
            {(d.event || d.day === 1) && <span className="sb-ribbon__num">{d.day}</span>}
          </span>
        ))}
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

  const months = ribbonMonths(props.events);
  const leaf = props.hearingDate ? <Stub date={props.hearingDate} small /> : null;
  const dayWidth = { "--sb-day": `${ribbonDayWidth(width, months, Boolean(leaf))}px` } as CSSProperties;
  const narrow = width < NARROW;
  return (
    <div className={narrow ? "sb-ribbon sb-ribbon--narrow" : "sb-ribbon"} ref={ref} aria-hidden="true">
      {width > 0 &&
        (narrow ? (
          <>
            {months.map((m) => (
              <div key={m.name} className="sb-ribbon__track" style={dayWidth}>
                <Month month={m} />
              </div>
            ))}
            {leaf && (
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
