/**
 * Day or night (SB-73): a radio group of three on a track, Day, Night and Same as device. The chosen
 * one sits higher, so at night it's lighter than its track. The arrow keys move the choice, as in any
 * radio group, and Home and End go to either end. It's only drawn where the build allows Night.
 */
import { useId, useRef, type KeyboardEvent } from "react";
import { Moon, Sun, type LucideIcon } from "lucide-react";
import { DAY_NIGHT } from "../copy";
import { useTheme, type ThemeChoice } from "../lib/theme";

const CHOICES: { key: ThemeChoice; label: string; Icon?: LucideIcon }[] = [
  { key: "day", label: DAY_NIGHT.day, Icon: Sun },
  { key: "night", label: DAY_NIGHT.night, Icon: Moon },
  { key: "device", label: DAY_NIGHT.device },
];

const STEP: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

export function DayNight(props: { className?: string }) {
  const { choice, choose, available } = useTheme();
  const labelId = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  if (!available) return null;

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, at: number) {
    const last = CHOICES.length - 1;
    const to = e.key === "Home" ? 0 : e.key === "End" ? last : e.key in STEP ? (at + STEP[e.key]! + CHOICES.length) % CHOICES.length : null;
    if (to === null) return;
    e.preventDefault();
    choose(CHOICES[to]!.key);
    buttons.current[to]?.focus();
  }

  return (
    <div className={["sb-daynight", props.className].filter(Boolean).join(" ")}>
      <span className="sb-daynight__label" id={labelId}>
        {DAY_NIGHT.label}
      </span>
      <div className="sb-daynight__set" role="radiogroup" aria-labelledby={labelId}>
        {CHOICES.map(({ key, label, Icon }, at) => (
          <button
            key={key}
            ref={(el) => {
              buttons.current[at] = el;
            }}
            type="button"
            role="radio"
            aria-checked={choice === key}
            tabIndex={choice === key ? 0 : -1}
            onClick={() => choose(key)}
            onKeyDown={(e) => onKeyDown(e, at)}
          >
            {Icon && <Icon className="sb-icon" aria-hidden="true" />}
            <span>{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
