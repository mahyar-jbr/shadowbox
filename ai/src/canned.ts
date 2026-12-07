// What readEvidence returns when the API has no way to read files yet (local runs
// and tests). Everything else in the module is real code.
import type { ReadEvidenceInput, ReadEvidenceResult } from "../../api/contract.ts";

/** A placeholder reading with the contract's shape: the exhibit's number as its title, no events. */
export async function cannedReadEvidence(input: ReadEvidenceInput): Promise<ReadEvidenceResult> {
  return {
    title: `Exhibit ${input.exhibitNumber}`,
    summary: "A file the user uploaded. The reader isn't connected yet.",
    maskedText: "",
    events: [],
  };
}
