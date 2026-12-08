// Which model the AI module calls, and where.
/** Nova 2 Lite through the US inference profile: prompts are processed only in US Regions. */
export const NOVA_MODEL_ID = "us.amazon.nova-2-lite-v1:0";
/** The Region our Bedrock client calls from. */
export const NOVA_REGION = "us-east-1";
/** Every line Nova writes for the user uses Canadian spelling (D76). */
export const CANADIAN_SPELLING =
  "Use Canadian spelling: colour, centre, mould, cheque, and practise as a verb (practice as a noun).";
