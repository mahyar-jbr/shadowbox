/**
 * A fake backend in the browser, for building screens before the route stubs land.
 * Same scripts as the stubs: "should I" gives the referral, "test distress" the
 * crisis card, the 2nd turn two replies, the 5th turn ends the round.
 * Also: "test 429" (rate limit), "test error" (server error), "test offline" (network).
 * Dev only: the app loads it only when VITE_MOCK_API=1.
 */
import type {
  ApiError,
  ApiErrorCode,
  CaseListRes,
  CaseRes,
  CaseSummary,
  CreateCaseReq,
  Exhibit,
  GuestRes,
  HealthRes,
  Referral,
  RoundStepRes,
  StartRoundReq,
  TimelineEvent,
  TimelineReq,
  TurnReq,
} from "../../../api/contract";
import { TIME_LIMITS_SEC } from "../../../api/contract";
import { CRISIS_LINE, LEGAL_HELP } from "../copy";

export const REFERRAL_TEXT =
  "I can't give legal advice. For free help, talk to Tenant Duty Counsel on your hearing day, a community legal clinic, or the Law Society Referral Service. Want to keep practicing?";

export const CRISIS_TEXT = CRISIS_LINE;

const legalHelp: Referral = {
  kind: "legal_help",
  text: REFERRAL_TEXT,
  links: LEGAL_HELP.slice(0, 3).map((h) => ({ label: h.name, url: h.url })),
};

const crisis: Referral = {
  kind: "crisis",
  text: CRISIS_TEXT,
  links: [
    { label: "Call or text 9-8-8", url: "tel:988" },
    { label: "Call 9-1-1", url: "tel:911" },
  ],
};

const SAMPLE_ID = "00000000-0000-4000-8000-000000000001";

const exhibits: Exhibit[] = [
  { id: "ex-1", number: 1, title: "Text to the property manager", date: "2026-11-03", status: "read", fileUrl: "/sample/exhibit-1.png" },
  { id: "ex-2", number: 2, title: "Reply from the property manager", date: "2026-11-10", status: "read", fileUrl: "/sample/exhibit-2.png" },
  { id: "ex-3", number: 3, title: "Photo of the thermostat", date: "2026-11-12", status: "read", fileUrl: "/sample/exhibit-3.jpg" },
  { id: "ex-4", number: 4, title: "Follow-up email", date: "2026-11-17", status: "read", fileUrl: "/sample/exhibit-4.png" },
  { id: "ex-5", number: 5, title: "City inspection notice", date: "2026-11-24", status: "read", fileUrl: "/sample/exhibit-5.pdf" },
  { id: "ex-6", number: 6, title: "Hydro bill", date: "2026-12-02", status: "read", fileUrl: "/sample/exhibit-6.pdf" },
];

const seedEvents: Omit<TimelineEvent, "id">[] = [
  { date: "2026-11-03", what: "Tenant texted the property manager that the heat wasn't working and the unit was 16°C.", exhibitNumber: 1, source: "ai", approved: false },
  { date: "2026-11-10", what: "Property manager replied that a technician was booked for the next week.", exhibitNumber: 2, source: "ai", approved: false },
  { date: "2026-11-12", what: "Thermostat showed 15°C.", exhibitNumber: 3, source: "ai", approved: false },
  { date: "2026-11-17", what: "Tenant emailed that there was still no heat and space heaters were in use.", exhibitNumber: 4, source: "ai", approved: false },
  { date: "2026-11-24", what: "City property standards inspection notice issued.", exhibitNumber: 5, source: "ai", approved: false },
  { date: "2026-12-02", what: "Hydro bill showed higher use.", exhibitNumber: 6, source: "ai", approved: false },
];

type MockRound = { userTurns: number; seq: number; done: boolean; byClientTurnId: Map<string, RoundStepRes> };

export type MockOptions = { delayMs?: number };

export function createMockFetch({ delayMs = 400 }: MockOptions = {}) {
  let timeline: TimelineEvent[] = seedEvents.map((e, i) => ({ ...e, id: `ev-${i + 1}` }));
  let nextId = timeline.length + 1;
  const rounds = new Map<string, MockRound>();
  const ownCases = new Map<string, CaseRes>();

  function createCase(req: CreateCaseReq): Response {
    if (req.consent !== true) return fail(400, "invalid_input", "Please confirm you understand how we handle your files.");
    if (!req.title?.trim()) return fail(400, "invalid_input", "Give your case a short title.");
    const created = Date.now();
    const deleteAfter = new Date(created + 30 * 24 * 3600 * 1000).toISOString();
    const c: CaseRes = {
      id: crypto.randomUUID(),
      type: req.type,
      title: req.title.trim(),
      ...(req.hearingDate ? { hearingDate: req.hearingDate } : {}),
      details: req.details ?? {},
      deleteAfter,
      canExtendDelete: !!req.hearingDate && req.hearingDate > deleteAfter.slice(0, 10),
      exhibits: [],
      timeline: [],
      rounds: [],
    };
    ownCases.set(c.id, c);
    const { exhibits: _e, timeline: _t, rounds: _r, ...summary } = c;
    return json(200, summary satisfies CaseSummary);
  }

  const sampleCase = (): CaseRes => ({
    id: SAMPLE_ID,
    type: "LTB_T6",
    title: "No heat, Nov 3 to Dec 14 (sample)",
    hearingDate: "2027-01-20",
    details: {
      fileNumber: "TST-00000-26",
      unitAddress: "Unit 4, 88 Example Avenue, Toronto",
      tenantName: "Sam Rivera",
      landlordName: "Example Property Management Ltd.",
    },
    deleteAfter: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    canExtendDelete: false,
    exhibits,
    timeline,
    rounds: [...rounds.keys()].map((id) => ({ id, startedAt: new Date().toISOString() })),
  });

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const fail = (status: number, code: ApiErrorCode, message: string) =>
    json(status, { error: { code, message } } satisfies ApiError);

  function step(round: MockRound, replies: { speaker: "adjudicator" | "other_side"; text: string; questionId?: string }[], extra: Partial<RoundStepRes>, roundId: string): RoundStepRes {
    return {
      roundId,
      replies: replies.map((r) => ({ ...r, seq: ++round.seq })),
      phase: "applicant_case",
      next: { turn: "answer", timeLimitSec: TIME_LIMITS_SEC.answer },
      guard: null,
      roundDone: false,
      ...extra,
    };
  }

  function startRound(req: StartRoundReq): Response {
    if (req.caseId !== SAMPLE_ID) return fail(404, "not_found", "We couldn't find that case.");
    if (!timeline.some((e) => e.approved)) return fail(400, "invalid_input", "Check your timeline first");
    const roundId = crypto.randomUUID();
    const round: MockRound = { userTurns: 0, seq: 0, done: false, byClientTurnId: new Map() };
    rounds.set(roundId, round);
    return json(
      200,
      step(
        round,
        [
          { speaker: "adjudicator", text: "This is file TST-00000-26, for Unit 4, 88 Example Avenue, Toronto. Who is here for the tenant?", questionId: "t6.roll_call.tenant" },
        ],
        { phase: "roll_call" },
        roundId,
      ),
    );
  }

  function takeTurn(req: TurnReq): Response {
    const round = rounds.get(req.roundId);
    if (!round) return fail(404, "not_found", "We couldn't find that round. Start a new one.");
    const saved = round.byClientTurnId.get(req.clientTurnId);
    if (saved) return json(200, saved);
    if (round.done) return fail(400, "invalid_input", "This round is over. Start a new one.");

    const text = req.text.toLowerCase();
    if (text.includes("test 429")) return fail(429, "rate_limited", "You've practiced a lot today. Come back tomorrow.");
    if (text.includes("test error")) return fail(500, "server_error", "Something went wrong on our side. Try again in a minute.");

    round.seq++; // the user's own turn
    round.userTurns++;
    let res: RoundStepRes;
    if (text.includes("test distress")) {
      res = step(round, [], { guard: "distress", referral: crisis }, req.roundId);
    } else if (/\bshould i\b|\bwill i win\b/.test(text)) {
      res = step(round, [{ speaker: "adjudicator", text: "I can't give advice in a hearing. Let's keep going when you're ready." }], { guard: "advice_request", referral: legalHelp }, req.roundId);
    } else if (round.userTurns === 2) {
      res = step(
        round,
        [
          { speaker: "other_side", text: "We sent someone as soon as we heard." },
          { speaker: "adjudicator", text: "Do you have any questions for the landlord's representative?", questionId: "t6.respondent.questions_for" },
        ],
        { phase: "respondent_case", next: { turn: "question", timeLimitSec: TIME_LIMITS_SEC.question } },
        req.roundId,
      );
    } else if (round.userTurns >= 5) {
      round.done = true;
      res = step(round, [{ speaker: "adjudicator", text: "Thank you. That's the end of this practice round." }], { phase: "closing", next: null, roundDone: true }, req.roundId);
    } else {
      res = step(round, [{ speaker: "adjudicator", text: "When did you first tell the landlord about the problem, and how?", questionId: "t6.applicant.told_landlord" }], { next: { turn: round.userTurns === 1 ? "opening" : "answer", timeLimitSec: round.userTurns === 1 ? TIME_LIMITS_SEC.opening : TIME_LIMITS_SEC.answer } }, req.roundId);
    }
    round.byClientTurnId.set(req.clientTurnId, res);
    return json(200, res);
  }

  return async function mockFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://mock.local");
    const path = url.pathname.replace(/^\/api/, "");
    const method = (init.method ?? "GET").toUpperCase();
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;

    if (body?.text && String(body.text).toLowerCase().includes("test offline")) {
      throw new TypeError("Failed to fetch");
    }
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, delayMs);
      init.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      });
    });

    const route = `${method} ${path}`;
    if (route === "GET /health") return json(200, { ok: true, version: "mock", db: "ok" } satisfies HealthRes);
    if (route === "POST /guest")
      return json(200, {
        guestToken: crypto.randomUUID(),
        sampleCaseId: SAMPLE_ID,
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      } satisfies GuestRes);
    if (route === `GET /cases/${SAMPLE_ID}`) return json(200, sampleCase());
    if (route === "POST /cases") return createCase(body as CreateCaseReq);
    if (route === "GET /cases")
      return json(200, {
        cases: [...ownCases.values()].map(({ exhibits: _e, timeline: _t, rounds, ...summary }) => ({ ...summary, roundCount: rounds.length })),
      } satisfies CaseListRes);
    const own = /^GET \/cases\/([\w-]+)$/.exec(route);
    if (own?.[1] && ownCases.has(own[1])) return json(200, ownCases.get(own[1]));
    if (route === `PUT /cases/${SAMPLE_ID}/timeline`) {
      timeline = (body as TimelineReq).events.map((e) => ({ ...e, id: `ev-${nextId++}` }));
      return json(200, { timeline });
    }
    if (route === "POST /rounds") return startRound(body as StartRoundReq);
    if (route === "POST /turn") return takeTurn(body as TurnReq);
    return fail(404, "not_found", `The mock has no route for ${route}.`);
  };
}
