const persianZero = 0x06f0;
const arabicIndicZero = 0x0660;
const latinDigits = "0123456789";
const persianDigits = "۰۱۲۳۴۵۶۷۸۹";

/** Turns Persian (۰-۹) and Arabic-Indic (٠-٩) digits into ASCII digits. Other characters are kept. */
export function toLatinDigits(value: string): string {
  let result = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= persianZero && code <= persianZero + 9) {
      result += latinDigits.charAt(code - persianZero);
    } else if (code >= arabicIndicZero && code <= arabicIndicZero + 9) {
      result += latinDigits.charAt(code - arabicIndicZero);
    } else {
      result += char;
    }
  }
  return result;
}

/** Turns ASCII digits into Persian digits. Other characters are kept. */
export function toPersianDigits(value: string | number | bigint): string {
  let result = "";
  for (const char of String(value)) {
    const index = latinDigits.indexOf(char);
    result += index >= 0 ? persianDigits.charAt(index) : char;
  }
  return result;
}

/**
 * Reads a whole toman amount typed by a person: Persian or Arabic digits, thousands separators
 * (`,` `٬` `،` spaces) and a trailing «تومان» are accepted. Returns the ASCII digit string or null.
 */
export function readWholeAmount(value: string): string | null {
  const compact = toLatinDigits(value)
    .replace(/تومان|ریال/g, "")
    .replace(/[\s,٬،_']/g, "")
    .trim();
  if (!/^\d{1,15}$/.test(compact)) {
    return null;
  }
  const trimmed = compact.replace(/^0+(?=\d)/, "");
  return trimmed;
}
