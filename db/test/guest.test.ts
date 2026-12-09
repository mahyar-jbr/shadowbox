import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";
import { test } from "node:test";
import { createGuest, ownsGuestCase, sampleExhibitFile } from "../guest.ts";
import type { GuestRpc } from "../guest.ts";
import seed from "../../sample/seed.json" with { type: "json" };

const sampleCaseId = "6e9d9493-7d49-4948-8cf2-f10b99210645";
const expiresAt = "2026-12-10T00:00:00.000Z";

test("guest creation returns only the contract fields and sends only a digest", async () => {
  const calls: Parameters<GuestRpc>[0][] = [];
  const rpc: GuestRpc = async (call) => {
    calls.push(call);
    return { sampleCaseId, expiresAt: "2026-12-10T00:00:00+00:00", internal: "not returned" };
  };
  const guest = await createGuest(rpc);
  const nextGuest = await createGuest(rpc);

  assert.deepEqual(Object.keys(guest).sort(), ["expiresAt", "guestToken", "sampleCaseId"]);
  assert.equal(guest.sampleCaseId, sampleCaseId);
  assert.equal(guest.expiresAt, expiresAt);
  assert.match(guest.guestToken, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(guest.guestToken, "base64url").byteLength, 32);
  assert.ok(guest.guestToken !== nextGuest.guestToken);
  assert.deepEqual(calls[0], {
    name: "create_sample_guest",
    args: { token_digest: `\\x${createHash("sha256").update(guest.guestToken).digest("hex")}`, sample: seed },
  });
  assert.ok(!JSON.stringify(calls).includes(guest.guestToken));
});

test("ownership binds the digest and case ID, and malformed credentials never reach the database", async () => {
  const token = "A".repeat(43);
  const args = { token_digest: `\\x${createHash("sha256").update(token).digest("hex")}`, case_id: sampleCaseId };
  let calls = 0;
  const rpc: GuestRpc = async (call) => {
    calls += 1;
    assert.deepEqual(call, { name: "owns_sample_guest_case", args });
    return true;
  };
  for (const malformedToken of [null, "", "A".repeat(42), `${token}=`, `${token}\n`, "!".repeat(43)]) {
    assert.equal(await ownsGuestCase(rpc, malformedToken, sampleCaseId), false);
  }
  assert.equal(await ownsGuestCase(rpc, token, "not-a-case-id"), false);
  assert.equal(await ownsGuestCase(rpc, token, `${sampleCaseId}\n`), false);
  assert.equal(calls, 0);
  assert.equal(await ownsGuestCase(rpc, token, sampleCaseId), true);
  assert.equal(calls, 1);
  assert.equal(await ownsGuestCase(async () => false, token, sampleCaseId), false);
});

test("guest service errors hide transport details and reject unexpected database responses", async () => {
  const failedTransport: GuestRpc = async () => { throw new Error("internal request data"); };
  await assert.rejects(createGuest(failedTransport), { message: "Could not start the sample case." });
  await assert.rejects(createGuest(async () => ({ sampleCaseId, expiresAt: "infinity" })), {
    message: "Could not start the sample case.",
  });
  for (const rpc of [failedTransport, async () => "true"]) {
    await assert.rejects(ownsGuestCase(rpc, "A".repeat(43), sampleCaseId), {
      message: "Could not verify the sample case.",
    });
  }
});

test("the six exhibit numbers resolve to shipped static files", async () => {
  assert.equal(seed.exhibits.length, 6);
  for (const exhibit of seed.exhibits) {
    assert.equal(sampleExhibitFile(exhibit.number), exhibit.file);
    const file = await stat(new URL(`../../web/public${exhibit.file}`, import.meta.url));
    assert.ok(file.isFile() && file.size > 0);
  }
  assert.equal(sampleExhibitFile(0), undefined);
  assert.equal(sampleExhibitFile(7), undefined);
});
