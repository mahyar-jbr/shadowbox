/**
 * The hearing-day checklist in the hearing pack.
 *
 * The pack view in web/ and the PDF route (GET /pack/:caseId) both import it,
 * so the screen and the PDF always say the same thing. Approved word for word
 * by Mahyar (D66): change it only with his OK.
 *
 * Written for LTB hearings, so it's shown only for LTB_T6 cases. Small Claims
 * gets its own list when that case type ships.
 *
 * Constants only, no imports, like contract.ts.
 */

/** The section heading, in the view and the PDF. */
export const HEARING_DAY_TITLE = "Hearing-day checklist";

/** The six items, in order. Show them as a numbered list. */
export const HEARING_DAY_CHECKLIST = [
  "Find the Zoom link in your Notice of Video Hearing. Test your camera, microphone and internet the day before.",
  "Join a few minutes early, from a quiet place. Have your file number and the rental unit's address ready for the roll call.",
  "Keep this pack and your numbered exhibits where you can see them. When you talk about an event, say its date and its exhibit number.",
  "The LTB's rules say each side gives the other side and the LTB the evidence they will rely on at least 7 days before the hearing, unless the LTB orders otherwise (LTB Rules of Procedure, Rule 19.1).",
  "On your hearing day, you can ask for Tenant Duty Counsel: free legal help at the hearing. Community legal clinics and the Law Society Referral Service can help before then.",
  "If both sides agree, a Dispute Resolution Officer may help you try to settle on the day.",
] as const;
