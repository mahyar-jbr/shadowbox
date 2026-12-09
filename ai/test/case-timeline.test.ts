import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { readCase, replaceTimeline } from "../../db/case-timeline.ts";
import type { CaseAccess, CaseTimelineTransport } from "../../db/case-timeline.ts";

const id = "d838f4e5-ef6b-47e2-8a41-49df0d6295dc";
const guest = { kind: "guest", token: "G".repeat(43) } satisfies CaseAccess;
const user = { kind: "signed-in", jwt: "fixture-user-jwt" } satisfies CaseAccess;
const event = { date: "2028-02-29", what: "Bank account number is 12345678. Exhibit 1 cost $148.20.", source: "user", approved: true, exhibitNumber: 1 };

function transport() {
  return {
    readAsUser: vi.fn<CaseTimelineTransport["readAsUser"]>().mockResolvedValue(null),
    readAsGuest: vi.fn<CaseTimelineTransport["readAsGuest"]>().mockResolvedValue(null),
    replaceAsUser: vi.fn<CaseTimelineTransport["replaceAsUser"]>().mockResolvedValue({ timeline: [] }),
    replaceAsGuest: vi.fn<CaseTimelineTransport["replaceAsGuest"]>().mockResolvedValue({ timeline: [] }),
    sampleExhibitFile: vi.fn<CaseTimelineTransport["sampleExhibitFile"]>(),
  } satisfies CaseTimelineTransport;
}

describe("case and timeline service", () => {
  it("passes the exact signed-in JWT or guest digest and hides lookup failures", async () => {
    const db = transport();
    expect((await readCase(db, user, id)).status).toBe(404);
    expect((await readCase(db, guest, id)).status).toBe(404);
    expect(db.readAsUser).toHaveBeenCalledExactlyOnceWith(user.jwt, { case_id: id });
    expect(db.readAsGuest).toHaveBeenCalledExactlyOnceWith({
      case_id: id, token_digest: `\\x${createHash("sha256").update(guest.token).digest("hex")}`,
    });
    db.readAsUser.mockRejectedValue({ status: 401, message: "gateway credential details" });
    expect(await readCase(db, user, id)).toEqual({
      status: 401, body: { error: { code: "unauthorized", message: "Sign in or open the sample case." } },
    });
  });

  it("prevents writes with missing or malformed credentials and forwards a signed-in replacement", async () => {
    const db = transport();
    expect((await replaceTimeline(db, user, id, { events: [event] })).status).toBe(200);
    expect(db.replaceAsUser).toHaveBeenCalledExactlyOnceWith(user.jwt, {
      case_id: id,
      events: [{ ...event, what: "Bank account number is [hidden]. Exhibit 1 cost $148.20." }],
    });
    expect((await replaceTimeline(db, null, id, { events: [event] })).status).toBe(401);
    expect((await replaceTimeline(db, { kind: "guest", token: "malformed" }, id, { events: [event] })).status).toBe(401);
    expect((await replaceTimeline(db, guest, "invalid uuid", { events: [event] })).status).toBe(404);
    expect(db.replaceAsGuest).not.toHaveBeenCalled();
  });

  it("accepts a leap day, masks text before the RPC, and accepts an empty replacement", async () => {
    const db = transport();
    const result = await replaceTimeline(db, guest, id, { events: [event] });
    expect(result).toEqual({ status: 200, body: { timeline: [] } });
    expect(db.replaceAsGuest).toHaveBeenCalledWith({
      case_id: id, token_digest: expect.stringMatching(/^\\x[a-f0-9]{64}$/),
      events: [{ ...event, what: "Bank account number is [hidden]. Exhibit 1 cost $148.20." }],
    });
    expect((await replaceTimeline(db, guest, id, { events: [] })).status).toBe(200);
    expect(db.replaceAsGuest.mock.lastCall?.[0].events).toEqual([]);
  });

  it("rejects malformed timelines and any event outside the contract before writing", async () => {
    const db = transport();
    const invalid = [
      { date: "2026-02-29" }, { date: "0000-01-01" }, { date: "2026-12-02T12:00:00Z" },
      { what: "  " }, { what: 42 }, { what: "x".repeat(2001) }, { source: "system" }, { approved: "true" }, { approved: undefined },
      { exhibitNumber: 0 }, { exhibitNumber: 2.5 }, { exhibitNumber: "1" }, { exhibitNumber: null }, { exhibitNumber: 2 ** 31 },
      { exhibitId: id }, { id },
    ];
    for (const body of [null, [], {}, { events: null }, { events: [], caseId: id }, { events: [null] }, { events: Array(201).fill(event) },
      ...invalid.map((fields) => ({ events: [event, { ...event, ...fields }] }))]) {
      expect((await replaceTimeline(db, guest, id, body)).status).toBe(400);
    }
    expect(db.replaceAsGuest).not.toHaveBeenCalled();
  });

  it("maps database failures to safe contract errors", async () => {
    const db = transport();
    db.replaceAsGuest.mockRejectedValueOnce({ code: "23503", detail: "internal exhibit data" });
    db.replaceAsGuest.mockRejectedValueOnce(new Error("internal database text"));
    db.replaceAsUser.mockRejectedValueOnce({ status: 409, code: "WRITE_CONFLICT" });
    expect(await replaceTimeline(db, guest, id, { events: [event] })).toEqual({
      status: 400, body: { error: { code: "invalid_input", message: "Choose exhibits from this case." } },
    });
    expect(await replaceTimeline(db, guest, id, { events: [event] })).toEqual({
      status: 500, body: { error: { code: "server_error", message: "Could not save the timeline." } },
    });
    expect(await replaceTimeline(db, user, id, { events: [event] })).toMatchObject({
      status: 400, body: { error: { code: "invalid_input" } },
    });
  });
});
