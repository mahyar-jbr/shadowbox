// Hides numbers that look like a SIN, a card or a bank account, as `[hidden]`.
// The API's masking module does the same before anything is saved; the reader runs
// this too, so its own output never carries one.
const HIDDEN = "[hidden]";

function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** The text with every SIN-, card- or account-like number replaced by `[hidden]`. */
export function maskNumbers(text: string): string {
  return (
    text
      // Cards: 13 to 19 digits, spaces or dashes allowed, that pass a Luhn check.
      .replace(/\b(?:\d[ -]?){12,18}\d\b/g, (m) => (luhn(m.replace(/\D/g, "")) ? HIDDEN : m))
      // SIN: 9 digits, optionally 3-3-3.
      .replace(/\b\d{3}[ -]?\d{3}[ -]?\d{3}\b/g, HIDDEN)
      // Bank accounts: 5 to 12 digits (spaces or dashes allowed) after a word like account or transit.
      .replace(
        /\b(account|acct|a\/c|transit|institution|branch)(\s*(?:number|no\.?|#))?\s*:?\s*((?:\d[ -]?){4,11}\d)\b/gi,
        (_m, word: string, label = "") => `${word}${label}: ${HIDDEN}`,
      )
  );
}
