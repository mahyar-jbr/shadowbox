/** Concept screens only (never shipped): the sample case's facts, a round in progress and a score. */
import { SCORE_CAPTION, type ScoreRes, type Speaker } from "../../../api/contract";

export const CASE = {
  title: "No heat in Unit 4 (sample case)",
  kind: "LTB Form T6, repairs",
  hearingDate: "2027-01-20",
  today: "2026-12-08",
};

export const EVENTS: { date: string; what: string; exhibit?: number }[] = [
  { date: "2026-11-03", what: "Texted the property manager that the heat isn't working.", exhibit: 1 },
  { date: "2026-11-10", what: "The property manager replied that a technician is booked.", exhibit: 2 },
  { date: "2026-11-12", what: "Photo of the thermostat at 15°C.", exhibit: 3 },
  { date: "2026-11-17", what: "Emailed that there is still no heat.", exhibit: 4 },
  { date: "2026-11-24", what: "City inspection: the heating isn't working.", exhibit: 5 },
  { date: "2026-12-02", what: "November hydro bill: 912 kWh, up from 388.", exhibit: 6 },
];

export const EXHIBITS: { number: number; title: string; kind: "pdf" | "photo" | "screenshot"; date: string }[] = [
  { number: 1, title: "Text to the property manager", kind: "screenshot", date: "2026-11-03" },
  { number: 2, title: "Reply from the property manager", kind: "screenshot", date: "2026-11-10" },
  { number: 3, title: "Photo of the thermostat", kind: "photo", date: "2026-11-12" },
  { number: 4, title: "Follow-up email", kind: "pdf", date: "2026-11-17" },
  { number: 5, title: "City inspection notice", kind: "pdf", date: "2026-11-24" },
  { number: 6, title: "Hydro bill for November", kind: "pdf", date: "2026-12-02" },
];

export const TURNS: { speaker: Speaker; seconds: number; text: string }[] = [
  { speaker: "adjudicator", seconds: 0, text: "This is file SAMPLE-T6-0001, for Unit 4, 88 Example Avenue, Toronto. Who is here for the tenant?" },
  { speaker: "user", seconds: 9, text: "I'm Sam Rivera, the tenant." },
  { speaker: "adjudicator", seconds: 14, text: "When did you first tell the landlord about the problem, and how?" },
  { speaker: "user", seconds: 21, text: "I texted the property manager on November 3. That text is Exhibit 1." },
  { speaker: "other_side", seconds: 38, text: "We sent someone as soon as we heard." },
  { speaker: "adjudicator", seconds: 44, text: "Do you have any questions for the landlord's representative?" },
];

export const SCORE: ScoreRes = {
  clarity: 78,
  checks: { dates: 20, exhibits: 18, answers: 22, time: 18 },
  highlights: [
    { quote: "The heat stopped a while ago and it was cold.", note: "This answer didn't say when it happened." },
    { quote: "The photos show the thermostat.", note: "This mentions evidence without its exhibit number." },
  ],
  caption: SCORE_CAPTION,
  metricsId: "concept",
};

export const ROUNDS = [
  { n: 1, date: "Dec 6", clarity: 61 },
  { n: 2, date: "Dec 7", clarity: 70 },
  { n: 3, date: "Today", clarity: 78 },
];
