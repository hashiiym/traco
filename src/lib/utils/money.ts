/**
 * Integer paise money utilities.
 * Never use floating-point arithmetic for financial sums or rounding.
 */

const INDIAN_INT_FORMATTER = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

/**
 * Parse a user-entered INR string (e.g. "1,250.50", "₹500", "-42.05") into integer paise.
 * Throws if invalid or not representable as a finite 2-decimal number.
 */
export function parseInrToPaise(input: string | number): number {
  if (typeof input === "number") {
    if (!Number.isFinite(input)) {
      throw new Error("Invalid monetary amount");
    }
    return parseInrToPaise(input.toFixed(2));
  }

  const trimmed = input.trim().replace(/[₹,\s]/g, "");
  if (!trimmed) {
    throw new Error("Amount is required");
  }

  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid INR amount: "${input}"`);
  }

  const negative = match[1] === "-";
  const rupeesStr = match[2];
  const fracRaw = match[3] ?? "";
  if (fracRaw.length > 2) {
    throw new Error("Amount cannot have more than 2 decimal places");
  }

  const paiseStr = fracRaw.padEnd(2, "0");
  const rupees = Number.parseInt(rupeesStr, 10);
  const paise = Number.parseInt(paiseStr, 10);
  const total = rupees * 100 + paise;

  if (!Number.isSafeInteger(total)) {
    throw new Error("Monetary amount exceeds safe precision limit");
  }

  return negative ? -total : total;
}

/**
 * Format integer paise into Indian numbering format (e.g. ₹1,25,000 or ₹1,250.50).
 */
export function formatPaiseToInr(
  paise: number,
  options: { showDecimals?: boolean; showSign?: boolean; mask?: boolean } = {}
): string {
  if (options.mask) {
    return "₹•••••";
  }

  if (!Number.isSafeInteger(paise)) {
    throw new Error("Monetary value must be an integer in paise");
  }

  const isNegative = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const remPaise = abs % 100;

  const intFormatted = INDIAN_INT_FORMATTER.format(rupees);
  const showDecimals = options.showDecimals ?? remPaise !== 0;
  const decPart = showDecimals ? `.${String(remPaise).padStart(2, "0")}` : "";
  const sign = isNegative ? "-" : options.showSign && paise > 0 ? "+" : "";

  return `${sign}₹${intFormatted}${decPart}`;
}

export function formatPaiseForInput(paise: number): string {
  if (!Number.isSafeInteger(paise)) {
    throw new Error("Monetary value must be an integer in paise");
  }
  const isNegative = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const base = rem === 0 ? `${rupees}` : `${rupees}.${String(rem).padStart(2, "0")}`;
  return isNegative ? `-${base}` : base;
}

export function assertSafePaise(value: number, label = "amount"): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be an integer in paise`);
  }
  return value;
}
