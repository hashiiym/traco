import { JWT } from "google-auth-library";
import { getValidatedSheetsReadEnv } from "@/lib/config/env";
import {
  ALL_SHEET_NAMES,
  CORE_SHEET_NAMES,
  deserializeSheetRows,
  OPTIONAL_SHEET_NAMES,
  OPTIONAL_V1_1_SHEET_NAMES,
  OPTIONAL_V1_2_SHEET_NAMES,
  SCHEMA_VERSION,
  SHEET_HEADERS,
  validateSheetHeader,
  type SheetName,
} from "./schema";
import type { DatabaseSnapshot } from "@/types/domain";

const SHEETS_API_BASE = "https://sheets.googleapis.com/v4/spreadsheets";
const SHEETS_SCOPES = ["https://www.googleapis.com/auth/spreadsheets"];

export class SheetsQuotaError extends Error {
  constructor(message = "Google Sheets API rate limit reached. Please retry shortly.") {
    super(message);
    this.name = "SheetsQuotaError";
  }
}

let cachedAuthClient: JWT | null = null;
let cachedEmail: string | null = null;

async function getAccessToken(): Promise<{ token: string; sheetId: string }> {
  const {
    GOOGLE_SHEET_ID: sheetId,
    GOOGLE_SERVICE_ACCOUNT_EMAIL: clientEmail,
    GOOGLE_PRIVATE_KEY: privateKey,
  } = getValidatedSheetsReadEnv();

  if (!cachedAuthClient || cachedEmail !== clientEmail) {
    cachedAuthClient = new JWT({
      email: clientEmail,
      key: privateKey,
      scopes: SHEETS_SCOPES,
    });
    cachedEmail = clientEmail;
  }
  const res = await cachedAuthClient.getAccessToken();
  if (!res.token) {
    throw new Error("Failed to obtain Google Sheets OAuth access token.");
  }
  return { token: res.token, sheetId };
}

/**
 * Bounded exponential backoff with jitter for transient 429 / 503 Google API errors.
 */
async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 4
): Promise<Response> {
  let attempt = 0;
  let lastError: unknown;

  while (attempt < maxAttempts) {
    attempt++;
    try {
      const response = await fetch(url, { ...init, cache: "no-store" });
      if (response.status === 429 || response.status === 503 || response.status === 502) {
        if (attempt >= maxAttempts) {
          throw new SheetsQuotaError(
            `Google Sheets temporary/quota error (HTTP ${response.status})`
          );
        }
        const baseDelay = 250 * Math.pow(2, attempt - 1);
        const jitter = Math.floor(Math.random() * 180);
        await new Promise((r) => setTimeout(r, baseDelay + jitter));
        continue;
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts) break;
      const baseDelay = 250 * Math.pow(2, attempt - 1);
      const jitter = Math.floor(Math.random() * 180);
      await new Promise((r) => setTimeout(r, baseDelay + jitter));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Google Sheets request failed after retries");
}

interface ValueRange {
  range: string;
  values?: unknown[][];
}

async function fetchExistingSheetTitles(token: string, sheetId: string): Promise<Set<string>> {
  const metaRes = await fetchWithRetry(
    `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}?fields=sheets.properties.title`,
    { method: "GET", headers: { Authorization: `Bearer ${token}` } }
  );
  if (!metaRes.ok) {
    throw new Error(`Failed to fetch spreadsheet metadata (HTTP ${metaRes.status})`);
  }
  const meta = (await metaRes.json()) as {
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  return new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter(Boolean) as string[]
  );
}

/**
 * Reads all sheets in a single batched Google Sheets API request.
 * Backward-compatible with V1.0 (14-sheet) spreadsheets before V1.1 savings tabs are initialized.
 */
export async function readFullSnapshotFromSheets(): Promise<DatabaseSnapshot> {
  const { token, sheetId } = await getAccessToken();

  const fetchBatch = async (names: SheetName[]) => {
    const rangesQuery = names
      .map((name) => `ranges=${encodeURIComponent(`${name}!A:Z`)}`)
      .join("&");
    const url = `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}/values:batchGet?${rangesQuery}&valueRenderOption=UNFORMATTED_VALUE`;
    return fetchWithRetry(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
  };

  let targetSheets: SheetName[] = [...ALL_SHEET_NAMES];
  let res = await fetchBatch(targetSheets);

  if (res.status === 400) {
    // Fallback for earlier spreadsheets where optional V1.1/V1.2 sheets have not been created yet
    const existingTitles = await fetchExistingSheetTitles(token, sheetId);
    targetSheets = ALL_SHEET_NAMES.filter(
      (name) => !OPTIONAL_SHEET_NAMES.has(name) || existingTitles.has(name)
    );
    res = await fetchBatch(targetSheets);
  }

  if (!res.ok) {
    throw new Error(`Google Sheets read failed (HTTP ${res.status})`);
  }

  const data = (await res.json()) as { valueRanges?: ValueRange[] };
  const byName = new Map<SheetName, unknown[][] | undefined>();
  const ranges = data.valueRanges ?? [];
  targetSheets.forEach((name, idx) => {
    byName.set(name, ranges[idx]?.values);
  });

  return {
    users: deserializeSheetRows("Users", byName.get("Users")),
    wallets: deserializeSheetRows("Wallets", byName.get("Wallets")),
    transactions: deserializeSheetRows("Transactions", byName.get("Transactions")),
    ledgerEntries: deserializeSheetRows("LedgerEntries", byName.get("LedgerEntries")),
    contacts: deserializeSheetRows("Contacts", byName.get("Contacts")),
    debts: deserializeSheetRows("Debts", byName.get("Debts")),
    settlements: deserializeSheetRows("Settlements", byName.get("Settlements")),
    categories: deserializeSheetRows("Categories", byName.get("Categories")),
    budgets: deserializeSheetRows("Budgets", byName.get("Budgets")),
    importBatches: deserializeSheetRows("ImportBatches", byName.get("ImportBatches")),
    merchantRules: deserializeSheetRows("MerchantRules", byName.get("MerchantRules")),
    reconciliations: deserializeSheetRows("Reconciliations", byName.get("Reconciliations")),
    auditLogs: deserializeSheetRows("AuditLogs", byName.get("AuditLogs")),
    settings: deserializeSheetRows("Settings", byName.get("Settings")),
    savingsTargets: deserializeSheetRows("SavingsTargets", byName.get("SavingsTargets")),
    savingsGoals: deserializeSheetRows("SavingsGoals", byName.get("SavingsGoals")),
    goalAllocations: deserializeSheetRows("GoalAllocations", byName.get("GoalAllocations")),
    wishlist: deserializeSheetRows("Wishlist", byName.get("Wishlist")),
  };
}

/**
 * Verifies Google Sheets connectivity and validates versioned headers
 * without returning or logging any credentials, IDs, or private records.
 */
export async function verifyGoogleSheetsConnectivity(): Promise<{
  ok: boolean;
  sheets_verified: number;
  schema_version: string;
  v1_1_savings_sheets_ready: boolean;
  v1_2_wishlist_sheet_ready: boolean;
  missing_optional_sheets?: string[];
}> {
  const { token, sheetId } = await getAccessToken();

  const checkSheets = async (names: SheetName[]) => {
    const rangesQuery = names
      .map((name) => `ranges=${encodeURIComponent(`${name}!1:1`)}`)
      .join("&");
    return fetchWithRetry(
      `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}/values:batchGet?${rangesQuery}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      }
    );
  };

  let targetSheets: SheetName[] = [...ALL_SHEET_NAMES];
  let missingOptional: string[] = [];
  let res = await checkSheets(targetSheets);

  if (res.status === 400) {
    const existingTitles = await fetchExistingSheetTitles(token, sheetId);
    targetSheets = CORE_SHEET_NAMES.concat(
      ALL_SHEET_NAMES.filter(
        (n) => OPTIONAL_SHEET_NAMES.has(n) && existingTitles.has(n)
      )
    );
    missingOptional = ALL_SHEET_NAMES.filter(
      (n) => OPTIONAL_SHEET_NAMES.has(n) && !existingTitles.has(n)
    );
    res = await checkSheets(targetSheets);
  }

  if (!res.ok) {
    throw new Error(`Google Sheets connectivity check failed (HTTP ${res.status})`);
  }

  const data = (await res.json()) as { valueRanges?: ValueRange[] };
  const ranges = data.valueRanges ?? [];

  targetSheets.forEach((name, idx) => {
    validateSheetHeader(name, ranges[idx]?.values?.[0]);
  });

  const v11Ready = !missingOptional.some((n) =>
    OPTIONAL_V1_1_SHEET_NAMES.has(n as SheetName)
  );
  const v12Ready = !missingOptional.some((n) =>
    OPTIONAL_V1_2_SHEET_NAMES.has(n as SheetName)
  );

  return {
    ok: true,
    sheets_verified: targetSheets.length,
    schema_version: SCHEMA_VERSION,
    v1_1_savings_sheets_ready: v11Ready,
    v1_2_wishlist_sheet_ready: v12Ready,
    ...(missingOptional.length > 0 ? { missing_optional_sheets: missingOptional } : {}),
  };
}

/**
 * Ensures all 14 TRACO_DATABASE sheets exist with exact versioned headers.
 * Safe to run idempotently via `npm run db:setup`.
 */
export async function ensureSpreadsheetSchema(): Promise<{
  createdSheets: SheetName[];
  initializedHeaders: SheetName[];
  validatedSheets: SheetName[];
}> {
  const { token, sheetId } = await getAccessToken();

  const metaRes = await fetchWithRetry(
    `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}?fields=sheets.properties.title`,
    { method: "GET", headers: { Authorization: `Bearer ${token}` } }
  );
  if (!metaRes.ok) {
    throw new Error(`Failed to fetch spreadsheet metadata (HTTP ${metaRes.status})`);
  }
  const meta = (await metaRes.json()) as {
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter(Boolean) as string[]
  );

  const createdSheets: SheetName[] = [];
  const missingSheets = ALL_SHEET_NAMES.filter((name) => !existingTitles.has(name));

  if (missingSheets.length > 0) {
    const batchRes = await fetchWithRetry(
      `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}:batchUpdate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          requests: missingSheets.map((title) => ({
            addSheet: { properties: { title } },
          })),
        }),
      }
    );
    if (!batchRes.ok) {
      throw new Error(`Failed to create missing sheets (HTTP ${batchRes.status})`);
    }
    createdSheets.push(...missingSheets);
  }

  // Check and initialize header rows where empty; validate existing ones
  const rangesQuery = ALL_SHEET_NAMES.map(
    (name) => `ranges=${encodeURIComponent(`${name}!1:1`)}`
  ).join("&");
  const hdrRes = await fetchWithRetry(
    `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}/values:batchGet?${rangesQuery}`,
    { method: "GET", headers: { Authorization: `Bearer ${token}` } }
  );
  if (!hdrRes.ok) {
    throw new Error(`Failed to read sheet headers (HTTP ${hdrRes.status})`);
  }
  const hdrData = (await hdrRes.json()) as { valueRanges?: ValueRange[] };
  const initializedHeaders: SheetName[] = [];
  const validatedSheets: SheetName[] = [];
  const updates: Array<{ range: string; values: string[][] }> = [];

  ALL_SHEET_NAMES.forEach((name, idx) => {
    const row = hdrData.valueRanges?.[idx]?.values?.[0];
    if (!row || row.length === 0) {
      updates.push({
        range: `${name}!A1`,
        values: [[...SHEET_HEADERS[name]]],
      });
      initializedHeaders.push(name);
    } else {
      validateSheetHeader(name, row);
      validatedSheets.push(name);
    }
  });

  if (updates.length > 0) {
    const updRes = await fetchWithRetry(
      `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}/values:batchUpdate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          valueInputOption: "RAW",
          data: updates,
        }),
      }
    );
    if (!updRes.ok) {
      throw new Error(`Failed to initialize sheet headers (HTTP ${updRes.status})`);
    }
  }

  // Ensure schema_version setting exists idempotently
  const settingsRes = await fetchWithRetry(
    `${SHEETS_API_BASE}/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(
      "Settings!A:D"
    )}?valueRenderOption=UNFORMATTED_VALUE`,
    { method: "GET", headers: { Authorization: `Bearer ${token}` } }
  );
  if (settingsRes.ok) {
    const settingsJson = (await settingsRes.json()) as { values?: unknown[][] };
    const settingsRows = deserializeSheetRows<{
      user_id: string;
      setting_key: string;
      setting_value: string;
    }>("Settings", settingsJson.values);
    const hasSchemaVersion = settingsRows.some(
      (r) => r.user_id === "system" && r.setting_key === "schema_version"
    );
    if (!hasSchemaVersion) {
      await fetchWithRetry(
        `${SHEETS_API_BASE}/${encodeURIComponent(
          sheetId
        )}/values/Settings!A:D:append?valueInputOption=RAW`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            values: [["system", "schema_version", SCHEMA_VERSION, new Date().toISOString()]],
          }),
        }
      );
    }
  }

  return { createdSheets, initializedHeaders, validatedSheets };
}
