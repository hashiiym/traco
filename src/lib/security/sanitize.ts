/**
 * Security utilities for spreadsheet/CSV formula injection prevention and text normalization.
 */

const FORMULA_PREFIXES = ["=", "+", "-", "@", "\t", "\r"];

/**
 * Escapes leading spreadsheet formula triggers so untrusted text cannot execute
 * formulas in Google Sheets or Excel when exported to CSV.
 * Uses a leading single quote for Google Sheets raw cells and CSV safety.
 */
export function escapeSpreadsheetFormula(value: string): string {
  const cleaned = value.replace(/\0/g, "");
  if (!cleaned) return "";
  if (FORMULA_PREFIXES.some((prefix) => cleaned.startsWith(prefix))) {
    return `'${cleaned}`;
  }
  return cleaned;
}

/**
 * Strips the defensive leading quote when reading back escaped display text,
 * if it was added only before a formula character.
 */
export function unescapeSpreadsheetFormula(value: string): string {
  if (value.length >= 2 && value.startsWith("'") && FORMULA_PREFIXES.some((p) => value[1] === p)) {
    return value.slice(1);
  }
  return value;
}

/**
 * Escapes a single CSV cell per RFC 4180 + formula injection defense.
 */
export function toSafeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '""';
  const str = typeof value === "number" ? String(value) : escapeSpreadsheetFormula(value);
  const quoted = str.replace(/"/g, '""');
  return `"${quoted}"`;
}

export function sanitizeShortText(value: string, maxLength = 240): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLength);
}

export function normalizeMerchantKey(merchant: string): string {
  return merchant
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
