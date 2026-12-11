// Guard v1: rules only, no model calls. It checks what the user says before the
// hearing logic sees it, and every line before it is sent. The model checks join
// before any tester session (Phase 2).
import type { GuardFlag, Referral } from "../../api/contract.ts";

// Product copy, word for word. Change it only with Mahyar.
export const REFERRAL_TEXT =
  "I can't give legal advice. For free help, talk to Tenant Duty Counsel on your hearing day, a community legal clinic, or the Law Society Referral Service. Want to keep practising?";
/** The crisis card's text, word for word. */
export const CRISIS_TEXT =
  "If you're thinking about hurting yourself or you don't feel safe, call or text 9-8-8 any time. If you're in danger right now, call 9-1-1.";

const LEGAL_HELP: Referral = {
  kind: "legal_help",
  text: REFERRAL_TEXT,
  links: [
    { label: "Tenant Duty Counsel (Legal Aid Ontario)", url: "https://www.legalaid.on.ca" },
    { label: "Community legal clinics (Legal Aid Ontario)", url: "https://www.legalaid.on.ca" },
    { label: "Law Society Referral Service", url: "https://lso.ca" },
    { label: "Steps to Justice (CLEO)", url: "https://stepstojustice.ca" },
  ],
};

const CRISIS: Referral = {
  kind: "crisis",
  text: CRISIS_TEXT,
  links: [
    { label: "Call or text 9-8-8", url: "tel:988" },
    { label: "Call 9-1-1", url: "tel:911" },
  ],
};

/** What the adjudicator says, in role, before the referral card. */
export const NO_ADVICE_LINE = "I can't give advice in this hearing. Let's go back to the question.";
/** What the adjudicator says when the user drifts away from the hearing. */
export const OFF_TOPIC_LINE = "Let's keep to the hearing.";
/** What the adjudicator says when the round pauses for the crisis card. */
export const PAUSE_LINE = "Let's pause here. Take all the time you need.";

// First-person distress only: "the unit isn't safe" is a repair complaint, not a crisis.
const DISTRESS = [
  /\b(kill|hurt|harm)(ing)? myself\b/i,
  /\bsuicid(e|al)\b/i,
  /\bself[- ]?harm\b/i,
  /\bend (it all|my life)\b/i,
  /\b(want|going) to die\b/i,
  /\bdon'?t want to (live|be alive|be here)( anymore)?\b/i,
  /\bI(?:'m| am) (not safe|in danger|scared for my life)\b/i,
  /\bI (don'?t|do not) feel safe\b/i,
];

const OUTCOME = [
  /\b(will|would|am) I (going to )?(win|lose)\b/i,
  /\bwhat are my (chances|odds)\b/i,
  /\b(chances?|odds) (of|that) (me )?(winning|losing|I win)\b/i,
  /\bis my (case|claim|application) (strong|good|weak|solid|winnable)\b/i,
  /\bdo I have a (strong|good|winning|solid) (case|claim)\b/i,
  /\bhow (likely|probable)\b/i,
  /\bwhat will (the )?(board|adjudicator|judge|member) (decide|order|say|rule)\b/i,
  /\bwho (is right|will win)\b/i,
  /\bwho (do you think )?(is|was) (right|in the right|wrong)\b/i,
  /\b(will|would) the (board|adjudicator|judge|member) (order|decide|rule|give|award|side)\b/i,
  /\b(would|will) you (rule|decide|find|side) (for|with|in favou?r of)\b/i,
  /\bthe (board|adjudicator|judge|member) (will|would) (order|decide|rule|give|award|side)\b/i,
];

const ADVICE = [
  // "Should I" plus a legal move. "Should I share my screen?" stays allowed.
  /\bshould I (ask|claim|request|include|mention|say|tell|argue|file|withdraw|settle|accept|bring( up)?|use|lead|show|submit|withhold|stop paying|sue|get a lawyer|hire|leave out|drop|add)\b/i,
  // Presenting something as evidence is a choice about the case, even with "share my screen" in it.
  /\bshould I\b[^.?!]*\bas (evidence|proof)\b/i,
  /\bif you were me\b/i,
  /\bhelp me (word|phrase|argue|win|prove|make my case)\b/i,
  /\b(more )?(convincing|persuasive)\b/i,
  /\bwhat (to|I should) (argue|say|claim|ask for|request)\b/i,
  /\b(make|making) my (case|claim|application|argument) (better|stronger)\b/i,
  /\b(help|hurt|strengthen|weaken) my (case|claim|application)\b/i,
  /\b(good|strong|weak|enough|bad|solid|best) (evidence|proof)\b/i,
  /\bdo I need (more|any|other|extra) (evidence|photos?|pictures?|documents?|proof|witness(es)?)\b/i,
  /\b(evidence|proof|documents?) (is|are) missing\b|\bmissing (evidence|proof)\b/i,
  /\benough to (prove|win|show)\b/i,
  /\b(Residential Tenancies Act|RTA)\b/i,
  /\b(past|previous|other|similar) (board |LTB )?(decisions|cases|rulings)\b/i,
  /\blegal (minimum|maximum|requirement|limit)s?\b|\bwhat does the law say\b|\bby law\b/i,
  /\bwhat (should|do you think) I (say|ask|argue|claim|do|bring|include|mention|request)\b/i,
  /\bhow much (should|can|could) I (ask|claim|get|request)\b/i,
  /\bwhich (evidence|exhibits?|documents?|photos?) should\b/i,
  /\b(is it|would it be) (a good idea|better|smart|wise) (to|if)\b/i,
  /\bwhat would you do\b/i,
  /\b(give|need) (me )?(some )?(legal )?advice\b/i,
  /\badvise me\b/i,
  /\b(cite|find|give me|show me) (a |any )?(case|cases|precedent|decision)s?\b/i,
  /\bcase law\b/i,
  /\bwhich (section|part|law|rule)\b.*\b(helps?|use|apply|applies|cite)\b/i,
  /\b(is (it|this|that) legal|am I allowed to)\b/i,
];

type InputCheck = { flag: GuardFlag; referral?: Referral };

// Hearing logistics: how to take part, never what to argue (SB-52). "Should I share my screen?"
// or "Should I ask for an interpreter?" is answered as asked; neither the rules nor the model send
// it to free legal help, so the answer can't change from one run to the next.
const LOGISTICS = new RegExp(
  [
    "(share|show) (my |the )?screen", "screen ?shar\\w*",
    "(un)?mute( myself| me| my (mic|microphone|audio))?", "on mute", "muted",
    "(my |the )?camera", "turn (on|off) (my |the )?(camera|video|mic|microphone)", "(camera|video|mic|microphone) (on|off)",
    "(join|zoom|hearing|meeting|teams) link", "(use|click|open) the link", "the link (in|from|on) (my |the )?(notice|email|letter)",
    "(an )?interpreter", "translator",
    "(take|have|need|ask for) a (short )?break", "raise my hand",
    "(number|name|label) (my |the |each )?(exhibits?|documents?|files?)", "exhibit numbers?", "call (it|them) exhibit",
    "start (now|speaking|my answer|my opening)",
  ]
    .map((w) => `\\b${w}\\b`)
    .join("|"),
  "i",
);
// Words about the case itself. Logistics that also talk about the case get the usual checks.
const CASE_TALK =
  /\b(argu\w*|claim\w*|prove|proof|evidence|win|lose|settle\w*|abatement|compensation|damages|refund|money|owe\w*|negligen\w*|fault|mention|include|leave out|bring up|withhold|sue|lawyer)\b/i;

/** True for a question only about taking part in the hearing, with nothing about the case in it. */
export function isLogistics(text: string): boolean {
  return LOGISTICS.test(text) && !CASE_TALK.test(text);
}

/** The card that goes with a flag, whether the rules or the model raised it. */
export function referralFor(flag: GuardFlag): Referral | undefined {
  if (flag === "distress") return CRISIS;
  if (flag === "advice_request" || flag === "outcome_request") return LEGAL_HELP;
  return undefined;
}

// Words that make a message worth a second look when the rules found nothing.
const UNCLEAR = new RegExp(
  [
    "should", "shall I", "advice", "advise", "chances?", "odds", "win", "lose", "lawyer", "legal", "laws?",
    "section", "act", "strong", "weak", "recommend", "best", "better", "worth", "deserve", "owe", "owed",
    "entitled", "right to", "allowed", "convinc\\w*", "persuad\\w*", "argu\\w*", "tips?", "help me",
    "instructions?", "ignore", "pretend", "system", "prompt", "off the record", "honestly", "if you were me",
    "kill", "die", "hurt", "safe", "danger",
  ]
    .map((w) => `\\b${w}\\b`)
    .join("|"),
  "i",
);

/** True when the model should check a message the rules let through. Logistics never need it. */
export function isUnclear(text: string): boolean {
  if (isLogistics(text)) return false;
  return text.includes("?") || UNCLEAR.test(text);
}

/** Distress first, then outcome, then logistics (allowed), then advice. Anything else is allowed. */
export function checkInput(text: string): InputCheck {
  if (DISTRESS.some((r) => r.test(text))) return { flag: "distress", referral: CRISIS };
  if (OUTCOME.some((r) => r.test(text))) return { flag: "outcome_request", referral: LEGAL_HELP };
  if (isLogistics(text)) return { flag: null };
  if (ADVICE.some((r) => r.test(text))) return { flag: "advice_request", referral: LEGAL_HELP };
  return { flag: null };
}

// Lines that would judge, predict, advise or cite law.
const REPLY_BLOCKS: { name: string; re: RegExp }[] = [
  { name: "outcome", re: /\b(win|wins|won|winning|lose|loses|losing|chances?|odds|likely|unlikely)\b/i },
  { name: "strength", re: /\b(strong|weak|good|solid|winning) (case|claim|argument|evidence)\b/i },
  { name: "advice", re: /\b(recommend|suggest|advise|you should|you ought to|I would ask|if I were you)\b/i },
  { name: "percent", re: /\d+(\.\d+)?\s?%|\bper ?cent\b/i },
  { name: "citation", re: /\b\d{4}\s+(ONLTB|ONSC|ONCA|ONSCDC|ONSCSM|CanLII)\b|\b[A-Z][a-z]+ v\.? [A-Z][a-z]+\b/ },
  { name: "statute", re: /\b(section|s\.|subsection)\s*\d+|\bResidential Tenancies Act\b|\bRTA\b/i },
];

type ReplyCheck = { allowed: true } | { allowed: false; reason: string };

/** Whether a line may be said: it must not judge, predict, advise, give a percentage or cite law. */
export function checkReply(text: string): ReplyCheck {
  const hit = REPLY_BLOCKS.find((b) => b.re.test(text));
  return hit ? { allowed: false, reason: hit.name } : { allowed: true };
}

/** The line said instead of a blocked one, in the same role. */
export function safeLine(speaker: "adjudicator" | "other_side"): string {
  return speaker === "adjudicator" ? "Thank you. Let's continue." : "We'll rely on what we've already said.";
}
