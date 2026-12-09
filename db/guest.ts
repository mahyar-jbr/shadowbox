/** Server-side sample case creation and guest-token authorization. */
import { createHash, randomBytes } from "node:crypto";
import type { GuestRes, SampleSeed } from "../api/contract.ts";
import sample from "../sample/seed.json" with { type: "json" };

const seed = sample as SampleSeed;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const caseIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export type GuestRpc = (call:
  | { name: "create_sample_guest"; args: { token_digest: string; sample: SampleSeed } }
  | { name: "owns_sample_guest_case"; args: { token_digest: string; case_id: string } }
) => Promise<unknown>;

export function tokenDigest(token: string): string {
  // PostgREST accepts PostgreSQL's hex input format for bytea JSON arguments.
  return `\\x${createHash("sha256").update(token).digest("hex")}`;
}

/** POST /guest logic. Only the response carries the original token. */
export async function createGuest(callRpc: GuestRpc): Promise<GuestRes> {
  try {
    const guestToken = randomBytes(32).toString("base64url");
    const result = await callRpc({
      name: "create_sample_guest",
      args: { token_digest: tokenDigest(guestToken), sample: seed },
    });
    if (!result || typeof result !== "object") throw new Error();
    const { sampleCaseId, expiresAt } = result as Partial<GuestRes>;
    if (typeof sampleCaseId !== "string" || !caseIdPattern.test(sampleCaseId) ||
      typeof expiresAt !== "string" || !Number.isFinite(Date.parse(expiresAt))) {
      throw new Error();
    }
    return { guestToken, sampleCaseId, expiresAt: new Date(expiresAt).toISOString() };
  } catch {
    throw new Error("Could not start the sample case.");
  }
}

/** Check an X-Guest-Token against a specific case and its database deadline. */
export async function ownsGuestCase(callRpc: GuestRpc, token: string | null, caseId: string): Promise<boolean> {
  if (!token || !tokenPattern.test(token) || !caseIdPattern.test(caseId)) return false;
  try {
    const result = await callRpc({
      name: "owns_sample_guest_case",
      args: { token_digest: tokenDigest(token), case_id: caseId },
    });
    if (typeof result === "boolean") return result;
  } catch {
    // Surface only the fixed message below. Transport errors can include request data.
  }
  throw new Error("Could not verify the sample case.");
}

/** Resolve a static file for an exhibit read through an authorized guest case. */
export function sampleExhibitFile(exhibitNumber: number): string | undefined {
  return seed.exhibits.find((exhibit) => exhibit.number === exhibitNumber)?.file;
}
