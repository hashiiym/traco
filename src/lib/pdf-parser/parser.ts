import { parseInrToPaise } from "@/lib/utils/money";
import type { TransactionType } from "@/types/domain";

export const CURRENT_PARSER_VERSION = "gpay-in-v2";

export interface ParsedStatementRow {
  client_row_id: string;
  occurred_at: string;
  amount_paise: number;
  direction: "debit" | "credit";
  suggested_type: TransactionType;
  merchant: string;
  status: "completed" | "failed" | "pending";
  external_reference: string;
  wallet_hint: string;
  needs_review: boolean;
  review_reasons: string[];
  raw_summary: string;
}

export interface StatementParseResult {
  parser_version: string;
  rows: ParsedStatementRow[];
  period_start: string;
  period_end: string;
  warnings: string[];
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const IST_OFFSET_MS = 330 * 60 * 1000;

/**
 * Parses Indian statement date/time strings in Asia/Kolkata -> UTC ISO string.
 * Returns null if date cannot be parsed reliably (never invents missing dates).
 */
export function parseStatementDateTimeToUtcIso(text: string): string | null {
  // Pattern 1: "10 Dec, 2026 04:15 PM" or "10 December 2026, 4:15 pm" or "10 Dec 2026"
  const namedMonthMatch =
    /\b(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})(?:[\s,]+(\d{1,2}):(\d{2})(?:\s*(AM|PM))?)?/i.exec(
      text
    );
  if (namedMonthMatch) {
    const day = Number.parseInt(namedMonthMatch[1], 10);
    const monthIdx = MONTH_MAP[namedMonthMatch[2].toLowerCase()];
    const year = Number.parseInt(namedMonthMatch[3], 10);
    if (monthIdx === undefined || day < 1 || day > 31 || year < 2000 || year > 2100) {
      return null;
    }

    let hour = namedMonthMatch[4] ? Number.parseInt(namedMonthMatch[4], 10) : 12;
    const minute = namedMonthMatch[5] ? Number.parseInt(namedMonthMatch[5], 10) : 0;
    const ampm = namedMonthMatch[6]?.toUpperCase();

    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;

    const utcMs = Date.UTC(year, monthIdx, day, hour, minute, 0, 0) - IST_OFFSET_MS;
    return new Date(utcMs).toISOString();
  }

  // Pattern 2: "DD/MM/YYYY" or "DD-MM-YYYY" with optional time
  const numericMatch =
    /\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[\s,]+(\d{1,2}):(\d{2})(?:\s*(AM|PM))?)?/i.exec(
      text
    );
  if (numericMatch) {
    const day = Number.parseInt(numericMatch[1], 10);
    const month = Number.parseInt(numericMatch[2], 10) - 1;
    const year = Number.parseInt(numericMatch[3], 10);
    if (month < 0 || month > 11 || day < 1 || day > 31) return null;

    let hour = numericMatch[4] ? Number.parseInt(numericMatch[4], 10) : 12;
    const minute = numericMatch[5] ? Number.parseInt(numericMatch[5], 10) : 0;
    const ampm = numericMatch[6]?.toUpperCase();
    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;

    const utcMs = Date.UTC(year, month, day, hour, minute, 0, 0) - IST_OFFSET_MS;
    return new Date(utcMs).toISOString();
  }

  return null;
}

const DATE_LINE_START_REGEX =
  /^(?:\d{1,2}\s+[A-Za-z]{3,9},?\s+\d{4}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})\b/;

const AMOUNT_REGEX = /(?:₹|INR|Rs\.?)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i;
const UPI_REF_REGEX =
  /(?:UPI\s*(?:Transaction|Txn)?\s*(?:ID|Ref(?:erence)?)|Ref(?:erence)?\s*(?:No|ID)|UTR)\s*[:#-]?\s*([A-Za-z0-9]{8,36})/i;
const BANK_HINT_REGEX =
  /(?:Paid\s+by|Credited\s+to|Debited\s+from|Bank|Account)\s*[:\-]?\s*([A-Za-z0-9\s]+?(?:XXXX\d{2,4}|\*{2,4}\d{2,4}|\bBank\b|UPI\s*Lite))/i;

function classifyDirectionAndStatus(blockText: string): {
  direction: "debit" | "credit" | null;
  status: "completed" | "failed" | "pending";
  suggestedType: TransactionType;
  reasons: string[];
} {
  const lower = blockText.toLowerCase();
  const reasons: string[] = [];

  let status: "completed" | "failed" | "pending" = "completed";
  if (/\bfailed\b|\bdeclined\b|\bcancelled\b/.test(lower)) {
    status = "failed";
  } else if (/\bpending\b|\bprocessing\b/.test(lower)) {
    status = "pending";
  }

  let direction: "debit" | "credit" | null = null;
  if (
    /\bpaid\s+to\b|\bsent\s+to\b|\bdebited\b|\bpayment\s+to\b|\bpaid\s+for\b|\bdebit\b/.test(
      lower
    )
  ) {
    direction = "debit";
  } else if (
    /\breceived\s+from\b|\bcredited\b|\brefund\s+from\b|\bcashback\b|\bcredit\b/.test(
      lower
    )
  ) {
    direction = "credit";
  } else if (/\bself\s+transfer\b|\bupi\s+lite\b/.test(lower)) {
    direction = "debit";
  }

  let suggestedType: TransactionType = direction === "credit" ? "income" : "expense";
  if (/\bself\s+transfer\b|\bupi\s+lite\s+top[- ]?up\b|\btransfer\s+between\b/.test(lower)) {
    suggestedType = "transfer";
    reasons.push("Verify source and destination wallets for self-transfer");
  } else if (/\brefund\b|\breversal\b|\bcashback\b/.test(lower)) {
    suggestedType = "refund";
    reasons.push("Confirm whether this credit offsets an earlier expense");
  } else if (direction === "credit") {
    reasons.push("Review credit: income, debt repayment received, refund, or borrowed");
  }

  if (status !== "completed") {
    reasons.push(`Transaction marked as ${status} (excluded from balances)`);
  }

  return { direction, status, suggestedType, reasons };
}

function extractMerchant(blockText: string): string {
  const paidTo =
    /(?:Paid\s+to|Sent\s+to|Received\s+from|Refund\s+from|Payment\s+to)\s+([^\n₹]+?)(?=\s+(?:₹|INR|Rs\.?|UPI|Completed|Failed|Pending|Paid\s+by|Credited|$))/i.exec(
      blockText
    );
  if (paidTo?.[1]) {
    return paidTo[1].replace(/\s+/g, " ").trim().slice(0, 120);
  }

  // Fallback: take first line minus date and amount
  const firstLine = blockText.split("\n")[0] ?? "";
  const cleaned = firstLine
    .replace(DATE_LINE_START_REGEX, "")
    .replace(AMOUNT_REGEX, "")
    .replace(/\b\d{1,2}:\d{2}\s*(?:AM|PM)?\b/gi, "")
    .replace(/\b(Completed|Failed|Pending|Debit|Credit)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned.slice(0, 120) || "Unknown merchant";
}

/**
 * Parses reconstructed statement lines from a Google Pay India PDF into normalized candidate rows.
 * Throws a clear error if the text contains no recognizable Google Pay transaction structure.
 */
export function parseGooglePayStatementLines(lines: string[]): StatementParseResult {
  const cleanedLines = lines
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 0);

  if (cleanedLines.length === 0) {
    throw new Error("No extractable text found in the PDF statement.");
  }

  // Group lines into logical transaction blocks starting on date lines
  const blocks: string[] = [];
  let currentBlock: string[] = [];

  for (const line of cleanedLines) {
    if (DATE_LINE_START_REGEX.test(line)) {
      if (currentBlock.length > 0) {
        blocks.push(currentBlock.join("\n"));
      }
      currentBlock = [line];
    } else if (currentBlock.length > 0) {
      // Stop appending footer/page-number boilerplate
      if (/^page\s+\d+\s+of\s+\d+$/i.test(line)) continue;
      currentBlock.push(line);
    }
  }
  if (currentBlock.length > 0) {
    blocks.push(currentBlock.join("\n"));
  }

  const rows: ParsedStatementRow[] = [];
  const warnings: string[] = [];

  blocks.forEach((block, index) => {
    const amountMatch = AMOUNT_REGEX.exec(block);
    const occurredAt = parseStatementDateTimeToUtcIso(block);
    if (!amountMatch || !occurredAt) {
      // Do not invent missing dates or amounts; record warning if block looked like a txn
      if (amountMatch || /UPI/i.test(block)) {
        warnings.push(`Skipped row ${index + 1}: missing valid date or amount.`);
      }
      return;
    }

    let amountPaise = 0;
    try {
      amountPaise = parseInrToPaise(amountMatch[1]);
    } catch {
      warnings.push(`Skipped row ${index + 1}: unparseable amount "${amountMatch[1]}".`);
      return;
    }
    if (amountPaise <= 0) return;

    const { direction, status, suggestedType, reasons } = classifyDirectionAndStatus(block);
    if (!direction) {
      warnings.push(`Row ${index + 1} (${amountMatch[0]}): payment direction unclear, defaulted to debit for review.`);
    }

    const resolvedDirection = direction ?? "debit";
    const refMatch = UPI_REF_REGEX.exec(block);
    const bankMatch = BANK_HINT_REGEX.exec(block);
    const merchant = extractMerchant(block);

    const reviewReasons = [...reasons];
    if (!direction) {
      reviewReasons.push("Payment direction could not be verified automatically");
    }
    if (merchant === "Unknown merchant") {
      reviewReasons.push("Merchant or contact name was unclear");
    }

    rows.push({
      client_row_id: `row_${index + 1}`,
      occurred_at: occurredAt,
      amount_paise: amountPaise,
      direction: resolvedDirection,
      suggested_type: suggestedType,
      merchant,
      status,
      external_reference: refMatch?.[1]?.trim() ?? "",
      wallet_hint: bankMatch?.[1]?.replace(/\s+/g, " ").trim() ?? "",
      needs_review: reviewReasons.length > 0,
      review_reasons: reviewReasons,
      raw_summary: block.split("\n")[0]?.slice(0, 140) ?? "",
    });
  });

  if (rows.length === 0) {
    throw new Error(
      "Could not detect any valid Google Pay transactions in this PDF. Please verify this is a Google Pay India transaction statement."
    );
  }

  const timestamps = rows.map((r) => Date.parse(r.occurred_at));
  const minTs = Math.min(...timestamps);
  const maxTs = Math.max(...timestamps);

  return {
    parser_version: CURRENT_PARSER_VERSION,
    rows,
    period_start: new Date(minTs).toISOString(),
    period_end: new Date(maxTs).toISOString(),
    warnings,
  };
}
