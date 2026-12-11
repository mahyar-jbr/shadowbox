/**
 * The cast's talking mouths (SB-89). When a reply plays in a natural voice, its loudness moves the
 * mouth: generative voices give no mouth timings. When there's no sound to measure (replies muted,
 * or the device's own voice), the line's letters move it. The studio tuned both on Polly's
 * generative Ruth, Stephen, Matthew and Danielle: 8 to 9 mouth changes a second, closed about a
 * quarter of the time, so any of the four looks the same.
 */

/** The four talking shapes. The resting ones (flat, side) belong to the face, not to speech. */
export type Mouth = "closed" | "open" | "wide" | "round";

// The loudness path, from the studio's handoff (design-wip/cast/SB-89-handoff.md)
const ATTACK = 0.6; // a louder frame moves the level this far toward it
const RELEASE = 0.25; // a quieter one, this far
const PEAK_FALL = 0.993; // auto-gain: the loudest recent level fades a little each frame
const PEAK_FLOOR = 0.02;
const CLOSE_BELOW = 0.18; // of the recent peak
const OPEN_FROM = 0.24; // once closed, it opens only from here
const WIDE_ABOVE = 0.85;
const WIDE_DOWN_TO = 0.7; // once wide, it stays wide down to here
const DIP = 0.7; // a 30% fall within DIP_MS is the gap between syllables
const DIP_MS = 60;
const HOLD_MS = 90; // each mouth holds at least this long
const VOICED = 0.3; // frames this loud count toward "dark" vowels
const DARK_SHARE = 0.15; // the darkest 15% of recent vowels round the lips
const DARK_FRAMES = 60;

/**
 * Follows a voice frame by frame. Give it the time, the frame's loudness (RMS) and its brightness
 * (the 100 to 3500 Hz energy centroid, in Hz); it answers with the new mouth when the mouth changes.
 */
export function loudnessMouth(): (t: number, rms: number, centroid: number) => Mouth | null {
  let level = 0;
  let peak = PEAK_FLOOR;
  let mouth: Mouth = "closed";
  let since = -Infinity;
  const recent: [number, number][] = [];
  const centroids: number[] = [];
  return (t, rms, centroid) => {
    level += (rms > level ? ATTACK : RELEASE) * (rms - level);
    peak = Math.max(peak * PEAK_FALL, level, PEAK_FLOOR);
    const n = level / peak;
    if (n > VOICED && centroid > 0) {
      centroids.push(centroid);
      if (centroids.length > DARK_FRAMES) centroids.shift();
    }
    const dark = centroids.length >= 10 ? [...centroids].sort((a, b) => a - b)[Math.floor(centroids.length * DARK_SHARE)]! : 0;
    recent.push([t, level]);
    while (recent.length > 0 && t - recent[0]![0] > DIP_MS) recent.shift();
    const dip = recent.length > 2 && level < recent[0]![1] * DIP;
    const open = mouth === "wide" || mouth === "round" ? WIDE_DOWN_TO : WIDE_ABOVE;
    const want: Mouth =
      n < (mouth === "closed" ? OPEN_FROM : CLOSE_BELOW) || dip ? "closed" : n > open ? (dark > 0 && centroid < dark ? "round" : "wide") : "open";
    if (want === mouth || t - since < HOLD_MS) return null;
    mouth = want;
    since = t;
    return mouth;
  };
}

/** One frame of a playing voice: its loudness and its brightness. */
export function readFrame(analyser: AnalyserNode, wave: Float32Array<ArrayBuffer>, spectrum: Float32Array<ArrayBuffer>): { rms: number; centroid: number } {
  analyser.getFloatTimeDomainData(wave);
  let sum = 0;
  for (const x of wave) sum += x * x;
  const rms = Math.sqrt(sum / wave.length);
  analyser.getFloatFrequencyData(spectrum);
  const binHz = analyser.context.sampleRate / analyser.fftSize;
  let energy = 0;
  let weighted = 0;
  for (let i = Math.round(100 / binHz); i < Math.round(3500 / binHz); i++) {
    const m = 10 ** (spectrum[i]! / 20);
    energy += m;
    weighted += m * i * binHz;
  }
  return { rms, centroid: energy > 0 ? weighted / energy : 0 };
}

/** A silent line's mouths stop after this long, however long the line. */
export const LETTERS_MAX_MS = 8000;

/**
 * A line's letters as [ms, mouth] marks, at a calm pace of about 15 characters a second: lips
 * closed on b, m, p, f and v, between words and longer at a comma or a full stop; wide on a, e
 * and i; round on o, u and w. It ends closed, at `maxMs` at the latest.
 */
export function letterMarks(text: string, maxMs = Infinity): [number, Mouth][] {
  const marks: [number, Mouth][] = [];
  let t = 0;
  for (const ch of text.toLowerCase()) {
    if (t >= maxMs) break;
    let m: Mouth = "open";
    let ms = 62;
    if ("aei".includes(ch)) m = "wide";
    else if ("ouw".includes(ch)) m = "round";
    else if ("bmpfv".includes(ch)) m = "closed";
    else if (ch === " ") [m, ms] = ["closed", 70];
    else if (",;:".includes(ch)) [m, ms] = ["closed", 180];
    else if (".?!".includes(ch)) [m, ms] = ["closed", 320];
    else if (!/[a-z']/.test(ch)) continue;
    if (marks.at(-1)?.[1] === m) {
      t += ms; // the same mouth holds: no flicker
      continue;
    }
    marks.push([t, m]);
    t += Math.max(ms, 60);
  }
  marks.push([Math.min(t, maxMs), "closed"]);
  return marks;
}

/** How long a line's letters take, up to `maxMs`. */
export const lettersMs = (text: string, maxMs = Infinity) => letterMarks(text, maxMs).at(-1)![0];
