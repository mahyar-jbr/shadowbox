// Shared sensitive-number masking for every text field before it is stored.
// This module is deliberately pure: it has no dependencies, side effects or logging.

const HIDDEN = "[hidden]";
const FORMATTED_NUMBER = /\d(?:[ -]?\d)*/g;

const BANK_LABEL_BEFORE =
  /\b(?:account|acct\.?|a\/c|transit|routing|institution|branch)(?:\s*(?:number|no\.?|#))?\s*(?::|-)?\s*$/iu;
const BANK_LABEL_AFTER =
  /^\s*(?:is\s+(?:the\s+)?)?(?:account|acct\.?|a\/c|transit|routing|institution|branch)(?:\s*(?:number|no\.?|#))?\b/iu;

const EXHIBIT_LABEL_BEFORE = /\b(?:exhibit|exh?\.?)(?:\s*(?:number|no\.?|#))?\s*:?[\s]*$/iu;
const EXHIBIT_LABEL_AFTER =
  /^\s*(?:is\s+(?:the\s+)?)?(?:exhibit|exh?\.?)\s*(?:number|no\.?|#)?\b/iu;

const MONEY_BEFORE =
  /(?:[$£€]\s*|\b(?:CAD|USD)\s*\$?\s*|\b(?:amount|balance|total|rent|fee|deposit|payment|price|cost)(?:\s+(?:due|paid|owing|was|is))?\s*:?\s*\$?\s*)$/iu;
const MONEY_AFTER = /^\s*(?:CAD|USD|dollars?|cents?)\b/iu;

const PHONE_LABEL_BEFORE =
  /\b(?:phone|telephone|tel\.?|mobile|cell|fax)(?:\s*(?:number|no\.?|#))?\s*:?[\s]*$/iu;
const PHONE_LABEL_AFTER = /^\s*(?:phone|telephone|tel\.?|mobile|cell|fax)(?:\s*(?:number|no\.?|#))?\b/iu;

const ADDRESS_LABEL_BEFORE = /\b(?:unit|suite|apartment|apt\.?)\s*#?\s*$/iu;
const ADDRESS_AFTER =
  /^\s+(?:[\p{L}][\p{L}'’.-]*\s+){0,4}(?:street|st\.?|avenue|ave\.?|road|rd\.?|boulevard|blvd\.?|drive|dr\.?|lane|ln\.?|court|ct\.?|way|crescent|cres\.?)\b/iu;

/** Returns whether a 13-to-19-digit candidate satisfies the Luhn checksum. */
function passesLuhn(digits: string): boolean {
  let sum = 0;
  let doubleDigit = false;

  for (let index = digits.length - 1; index >= 0; index--) {
    let digit = Number(digits[index]);
    if (doubleDigit) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleDigit = !doubleDigit;
  }

  return sum % 10 === 0;
}

function isRealIsoDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().startsWith(date);
}

function isPlausibleHyphenatedDate(date: string): boolean {
  const match = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(date);
  if (!match) return false;
  const first = Number(match[1]);
  const second = Number(match[2]);
  return first >= 1 && first <= 31 && second >= 1 && second <= 31 && (first <= 12 || second <= 12);
}

/** Protects a date, date followed by an hour, or a compact range/list of ISO dates. */
function isDateLike(candidate: string): boolean {
  const dateAndHour = /^(\d{4}-\d{2}-\d{2}|\d{1,2}-\d{1,2}-\d{4})(?:[ T](\d{1,2}))?$/.exec(candidate);
  if (dateAndHour) {
    const validDate = isRealIsoDate(dateAndHour[1]) || isPlausibleHyphenatedDate(dateAndHour[1]);
    const validHour = dateAndHour[2] === undefined || Number(dateAndHour[2]) <= 23;
    if (validDate && validHour) return true;
  }

  const dates = candidate.match(/\d{4}-\d{2}-\d{2}/g);
  if (!dates?.length || dates.some((date) => !isRealIsoDate(date))) return false;
  return ["-", " ", " - "].some((separator) => dates.join(separator) === candidate);
}

/** Protects North American phone formatting and a possible extension. */
function isPhoneLike(candidate: string, hasInternationalPrefix: boolean): boolean {
  if (hasInternationalPrefix && /^\d(?:[ -]?\d){6,14}$/.test(candidate)) return true;
  return /^(?:1[ -])?\d{3}[ -]\d{3}[ -]\d{4}(?:[ -]\d{1,6})?$/.test(candidate);
}

function hasBankLabel(before: string, after: string): boolean {
  return BANK_LABEL_BEFORE.test(before) || BANK_LABEL_AFTER.test(after);
}

function hasProtectedContext(source: string, candidate: string, start: number, end: number): boolean {
  const beforeCharacter = source[start - 1] ?? "";
  const afterCharacter = source[end] ?? "";

  // A numeric run inside a word or identifier is not a standalone sensitive number.
  if (/^[\p{L}_]$/u.test(beforeCharacter) || /^[\p{L}_]$/u.test(afterCharacter)) return true;

  const before = source.slice(Math.max(0, start - 64), start);
  const after = source.slice(end, end + 64);

  return (
    isDateLike(candidate) ||
    isPhoneLike(candidate, beforeCharacter === "+") ||
    PHONE_LABEL_BEFORE.test(before) ||
    PHONE_LABEL_AFTER.test(after) ||
    EXHIBIT_LABEL_BEFORE.test(before) ||
    EXHIBIT_LABEL_AFTER.test(after) ||
    MONEY_BEFORE.test(before) ||
    MONEY_AFTER.test(after) ||
    ADDRESS_LABEL_BEFORE.test(before) ||
    ADDRESS_AFTER.test(after)
  );
}

/**
 * Replaces SIN-like, Luhn-valid card-like and labelled bank-account-like numbers
 * with `[hidden]`, without logging or otherwise exposing the input.
 */
export function maskNumbers(text: string): string {
  if (!text) return text;

  return text.replace(FORMATTED_NUMBER, (candidate, offset: number, source: string) => {
    const digits = candidate.replace(/\D/g, "");
    const end = offset + candidate.length;
    const before = source.slice(Math.max(0, offset - 64), offset);
    const after = source.slice(end, end + 64);

    if (hasProtectedContext(source, candidate, offset, end)) return candidate;
    if (digits.length === 9) return HIDDEN;
    if (digits.length >= 13 && digits.length <= 19 && passesLuhn(digits)) return HIDDEN;
    if (digits.length >= 5 && digits.length <= 12 && hasBankLabel(before, after)) return HIDDEN;
    return candidate;
  });
}
