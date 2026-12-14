/**
 * Date and timezone utilities.
 * All financial date ranges are computed in Asia/Kolkata (+05:30).
 * All timestamps are stored as UTC ISO-8601 strings.
 */

export const TRACO_TIMEZONE = "Asia/Kolkata";
const IST_OFFSET_MS = 330 * 60 * 1000; // +05:30 fixed offset (India observes no DST)

function toIstShiftedDate(utcDate: Date): Date {
  return new Date(utcDate.getTime() + IST_OFFSET_MS);
}

export function nowUtcIso(): string {
  return new Date().toISOString();
}

export function getIstMonthKey(dateInput: Date | string = new Date()): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const ist = toIstShiftedDate(date);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function getIstDateKey(dateInput: Date | string = new Date()): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const ist = toIstShiftedDate(date);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getIstMonthRangeUtc(monthKey: string): { startUtc: string; endUtc: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) {
    throw new Error(`Invalid month key "${monthKey}". Expected YYYY-MM`);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10); // 1-12

  const startMs = Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS;
  const endMs = Date.UTC(year, month, 1, 0, 0, 0, 0) - IST_OFFSET_MS - 1;

  return {
    startUtc: new Date(startMs).toISOString(),
    endUtc: new Date(endMs).toISOString(),
  };
}

export function getIstDayRangeUtc(dateKey: string): { startUtc: string; endUtc: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    throw new Error(`Invalid date key "${dateKey}". Expected YYYY-MM-DD`);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);

  const startMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) - IST_OFFSET_MS;
  const endMs = Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0) - IST_OFFSET_MS - 1;

  return {
    startUtc: new Date(startMs).toISOString(),
    endUtc: new Date(endMs).toISOString(),
  };
}

export function getPresetRangeUtc(
  preset: "today" | "this_week" | "this_month" | "last_month" | "last_3_months",
  referenceDate: Date = new Date()
): { startUtc: string; endUtc: string } {
  const ist = toIstShiftedDate(referenceDate);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  const d = ist.getUTCDate();

  if (preset === "today") {
    const startMs = Date.UTC(y, m, d, 0, 0, 0, 0) - IST_OFFSET_MS;
    const endMs = Date.UTC(y, m, d + 1, 0, 0, 0, 0) - IST_OFFSET_MS - 1;
    return { startUtc: new Date(startMs).toISOString(), endUtc: new Date(endMs).toISOString() };
  }

  if (preset === "this_week") {
    const dayOfWeek = ist.getUTCDay(); // 0 Sun .. 6 Sat; Monday start
    const diffToMonday = (dayOfWeek + 6) % 7;
    const startMs = Date.UTC(y, m, d - diffToMonday, 0, 0, 0, 0) - IST_OFFSET_MS;
    const endMs = Date.UTC(y, m, d + 1, 0, 0, 0, 0) - IST_OFFSET_MS - 1;
    return { startUtc: new Date(startMs).toISOString(), endUtc: new Date(endMs).toISOString() };
  }

  if (preset === "this_month") {
    return getIstMonthRangeUtc(getIstMonthKey(referenceDate));
  }

  if (preset === "last_month") {
    const prev = new Date(Date.UTC(y, m - 1, 15));
    return getIstMonthRangeUtc(`${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`);
  }

  // last_3_months: current month plus prior 2 full months
  const startMs = Date.UTC(y, m - 2, 1, 0, 0, 0, 0) - IST_OFFSET_MS;
  const endMs = Date.UTC(y, m + 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS - 1;
  return { startUtc: new Date(startMs).toISOString(), endUtc: new Date(endMs).toISOString() };
}

export function formatIstDateTime(isoUtc: string): string {
  const date = new Date(isoUtc);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TRACO_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function formatIstDate(isoUtc: string): string {
  const date = new Date(isoUtc);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: TRACO_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function getDaysRemainingInIstMonth(referenceDate: Date = new Date()): number {
  const ist = toIstShiftedDate(referenceDate);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  const d = ist.getUTCDate();
  const totalDays = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Math.max(1, totalDays - d + 1);
}

export function toIstDatetimeLocalValue(isoUtc: string): string {
  const date = new Date(isoUtc);
  const ist = toIstShiftedDate(date);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const mm = String(ist.getUTCMinutes()).padStart(2, "0");
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export function istDatetimeLocalToUtcIso(localValue: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(localValue.trim());
  if (!match) {
    const parsed = new Date(localValue);
    if (Number.isNaN(parsed.getTime())) {
      throw new Error(`Invalid date/time: "${localValue}"`);
    }
    return parsed.toISOString();
  }
  const y = Number.parseInt(match[1], 10);
  const m = Number.parseInt(match[2], 10);
  const d = Number.parseInt(match[3], 10);
  const hh = Number.parseInt(match[4], 10);
  const mm = Number.parseInt(match[5], 10);
  const utcMs = Date.UTC(y, m - 1, d, hh, mm, 0, 0) - IST_OFFSET_MS;
  return new Date(utcMs).toISOString();
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) {
    throw new Error(`Invalid month key "${monthKey}". Expected YYYY-MM`);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10) - 1;
  const shifted = new Date(Date.UTC(year, month + deltaMonths, 15));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function formatIstMonthLabel(
  monthKey: string,
  monthFormat: "long" | "short" = "long"
): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10) - 1;
  const date = new Date(Date.UTC(year, month, 15, 0, 0, 0, 0));
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    month: monthFormat,
    year: "numeric",
  }).format(date);
}

export function getRecentIstMonthKeys(endMonthKey: string, count: number): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    keys.push(shiftMonthKey(endMonthKey, -i));
  }
  return keys;
}

export function getMonthsUntilTargetDate(
  fromMonthKey: string,
  targetDateStr: string
): number | null {
  if (!targetDateStr) return null;
  const fromMatch = /^(\d{4})-(\d{2})$/.exec(fromMonthKey);
  const targetMatch = /^(\d{4})-(\d{2})/.exec(targetDateStr.trim());
  if (!fromMatch || !targetMatch) return null;

  const fromIdx =
    Number.parseInt(fromMatch[1], 10) * 12 + (Number.parseInt(fromMatch[2], 10) - 1);
  const targetIdx =
    Number.parseInt(targetMatch[1], 10) * 12 + (Number.parseInt(targetMatch[2], 10) - 1);
  const diff = targetIdx - fromIdx + 1;
  return Math.max(1, diff);
}

export function isValidIstDateKey(dateKey: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return false;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function shiftIstDateKey(dateKey: string, deltaDays: number): string {
  if (!isValidIstDateKey(dateKey)) {
    throw new Error(`Invalid date key "${dateKey}". Expected YYYY-MM-DD`);
  }
  const [y, m, d] = dateKey.split("-").map((n) => Number.parseInt(n, 10));
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const sy = shifted.getUTCFullYear();
  const sm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const sd = String(shifted.getUTCDate()).padStart(2, "0");
  return `${sy}-${sm}-${sd}`;
}

export type ExportDatePreset =
  | "today"
  | "last_7_days"
  | "last_30_days"
  | "this_month"
  | "previous_month"
  | "this_year"
  | "all_time"
  | "custom";

export function getExportPresetRangeUtc(
  preset: Exclude<ExportDatePreset, "custom" | "all_time">,
  referenceDate: Date = new Date()
): { startUtc: string; endUtc: string; startDateKey: string; endDateKey: string } {
  const todayKey = getIstDateKey(referenceDate);

  if (preset === "today") {
    const r = getIstDayRangeUtc(todayKey);
    return { ...r, startDateKey: todayKey, endDateKey: todayKey };
  }
  if (preset === "last_7_days") {
    const startKey = shiftIstDateKey(todayKey, -6);
    return {
      startUtc: getIstDayRangeUtc(startKey).startUtc,
      endUtc: getIstDayRangeUtc(todayKey).endUtc,
      startDateKey: startKey,
      endDateKey: todayKey,
    };
  }
  if (preset === "last_30_days") {
    const startKey = shiftIstDateKey(todayKey, -29);
    return {
      startUtc: getIstDayRangeUtc(startKey).startUtc,
      endUtc: getIstDayRangeUtc(todayKey).endUtc,
      startDateKey: startKey,
      endDateKey: todayKey,
    };
  }
  if (preset === "this_month") {
    const monthKey = getIstMonthKey(referenceDate);
    const { startUtc, endUtc } = getIstMonthRangeUtc(monthKey);
    return {
      startUtc,
      endUtc,
      startDateKey: getIstDateKey(startUtc),
      endDateKey: getIstDateKey(endUtc),
    };
  }
  if (preset === "previous_month") {
    const prevMonthKey = shiftMonthKey(getIstMonthKey(referenceDate), -1);
    const { startUtc, endUtc } = getIstMonthRangeUtc(prevMonthKey);
    return {
      startUtc,
      endUtc,
      startDateKey: getIstDateKey(startUtc),
      endDateKey: getIstDateKey(endUtc),
    };
  }

  // this_year
  const ist = toIstShiftedDate(referenceDate);
  const year = ist.getUTCFullYear();
  const startDateKey = `${year}-01-01`;
  const endDateKey = `${year}-12-31`;
  return {
    startUtc: getIstDayRangeUtc(startDateKey).startUtc,
    endUtc: getIstDayRangeUtc(endDateKey).endUtc,
    startDateKey,
    endDateKey,
  };
}
