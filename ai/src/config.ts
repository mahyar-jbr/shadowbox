// Which model the AI module calls, and where.
/** Nova 2 Lite through the US inference profile: prompts are processed only in US Regions. */
export const NOVA_MODEL_ID = "us.amazon.nova-2-lite-v1:0";
/** The US Regions the `us.` profile routes within. Calling from any of them keeps prompts in the US. */
export const US_REGIONS = ["us-east-1", "us-east-2", "us-west-2"] as const;

/**
 * The Region our Bedrock client calls from: NOVA_REGION when it is a US Region, else
 * us-east-1. A setting, because a new account can get Nova access in one US Region
 * before another.
 */
export function novaRegion(value: string | undefined): (typeof US_REGIONS)[number] {
  return US_REGIONS.find((r) => r === value) ?? "us-east-1";
}
export const NOVA_REGION = novaRegion(process.env.NOVA_REGION);
/** Every line Nova writes for the user uses Canadian spelling (D76). */
export const CANADIAN_SPELLING =
  "Use Canadian spelling: colour, centre, mould, cheque, and practise as a verb (practice as a noun).";
