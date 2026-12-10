import { createHmac, randomUUID } from "crypto";
import { getValidatedAppsScriptEnv } from "@/lib/config/env";
import { SHEET_HEADERS, type SheetName } from "./schema";

export interface GatewayAppendOp {
  sheet: SheetName;
  rows: (string | number)[][];
}

export interface GatewayRowUpdateOp {
  sheet: SheetName;
  idColumn: string;
  idValue: string;
  updates: Record<string, string | number>;
}

export interface GatewayMutationPayload {
  operation_id: string;
  user_id: string;
  appends: GatewayAppendOp[];
  updates: GatewayRowUpdateOp[];
  audit?: (string | number)[];
}

export interface GatewayResponse {
  ok: boolean;
  status: "committed" | "duplicate_operation" | "pong" | "rejected";
  operation_id?: string;
  schema_version?: string;
  sheets_verified?: number;
  sheets_service_enabled?: boolean;
  message?: string;
}

class DeterministicGatewayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeterministicGatewayError";
  }
}

export function signGatewayPayload(
  secret: string,
  timestampSec: string,
  nonce: string,
  bodyJson: string
): string {
  return createHmac("sha256", secret)
    .update(`${timestampSec}.${nonce}.${bodyJson}`)
    .digest("hex");
}

function describeNonJsonGatewayResponse(status: number, rawText: string): string {
  const trimmed = rawText.trim();
  const isHtml = trimmed.startsWith("<") || trimmed.toLowerCase().includes("<!doctype");
  if (!isHtml) {
    return `Apps Script write gateway returned invalid non-JSON response (HTTP ${status})`;
  }

  const titleMatch = trimmed.match(/<title>(.*?)<\/title>/i);
  const title = titleMatch?.[1]?.trim();

  if (status === 401 || status === 403 || status === 404) {
    return `Apps Script gateway URL returned HTTP ${status} HTML${title ? ` (${title})` : ""}. Verify APPS_SCRIPT_URL is a live Web App /exec URL deployed with "Execute as: Me" and "Who has access: Anyone".`;
  }

  return `Apps Script gateway returned HTML${title ? ` (${title})` : ""} instead of JSON (HTTP ${status}). Verify the Web App deployment and permissions.`;
}

async function postSignedToGateway(
  bodyObj: Record<string, unknown>,
  maxAttempts = 3
): Promise<GatewayResponse> {
  const { APPS_SCRIPT_URL: url, APPS_SCRIPT_SIGNING_SECRET: secret } =
    getValidatedAppsScriptEnv();

  const bodyJson = JSON.stringify(bodyObj);
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const timestampSec = String(Math.floor(Date.now() / 1000));
    const nonce = randomUUID();
    const signature = signGatewayPayload(secret, timestampSec, nonce, bodyJson);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Traco-Timestamp": timestampSec,
          "X-Traco-Nonce": nonce,
          "X-Traco-Signature": signature,
        },
        body: JSON.stringify({
          payload: bodyJson,
          timestamp: timestampSec,
          nonce,
          signature,
        }),
        cache: "no-store",
      });

      if (response.status === 429 || response.status === 503) {
        if (attempt < maxAttempts) {
          const delay =
            300 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 150);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
      }

      const rawText = await response.text();
      let json: GatewayResponse;
      try {
        json = JSON.parse(rawText) as GatewayResponse;
      } catch {
        const msg = describeNonJsonGatewayResponse(response.status, rawText);
        if (response.status === 401 || response.status === 403 || response.status === 404) {
          throw new DeterministicGatewayError(msg);
        }
        throw new Error(msg);
      }

      if (!response.ok || !json.ok) {
        const msg =
          json.message || `Write gateway rejected operation (HTTP ${response.status})`;
        if (json.status === "rejected" || response.status === 401 || response.status === 403) {
          throw new DeterministicGatewayError(msg);
        }
        throw new Error(msg);
      }

      return json;
    } catch (err) {
      if (err instanceof DeterministicGatewayError) {
        throw err;
      }
      lastError = err;
      if (attempt < maxAttempts) {
        const delay =
          300 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 150);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Failed to communicate with Apps Script write gateway");
}

/**
 * Sends a signed, authenticated server-to-server mutation batch to the
 * Google Apps Script write gateway (protected by LockService).
 */
export async function commitViaAppsScriptGateway(
  payload: GatewayMutationPayload
): Promise<GatewayResponse> {
  // Validate update column names against fixed schema headers before sending
  for (const upd of payload.updates) {
    const validCols = new Set<string>(SHEET_HEADERS[upd.sheet]);
    if (!validCols.has(upd.idColumn)) {
      throw new Error(`Invalid idColumn "${upd.idColumn}" for sheet "${upd.sheet}"`);
    }
    for (const col of Object.keys(upd.updates)) {
      if (!validCols.has(col)) {
        throw new Error(`Invalid update column "${col}" for sheet "${upd.sheet}"`);
      }
    }
  }

  return postSignedToGateway({
    action: "mutate",
    ...payload,
    headers: SHEET_HEADERS,
  });
}

/**
 * Verifies signed connectivity and LockService availability on the Apps Script gateway
 * without mutating any spreadsheet rows.
 */
export async function verifyAppsScriptGatewayConnectivity(): Promise<{
  ok: boolean;
  status: string;
  schema_version?: string;
  sheets_verified?: number;
  sheets_service_enabled?: boolean;
}> {
  const res = await postSignedToGateway(
    {
      action: "ping",
      operation_id: `ping_${randomUUID()}`,
    },
    2
  );
  if (!res.ok || res.status !== "pong") {
    throw new Error(res.message || `Unexpected Apps Script ping status: ${res.status}`);
  }
  return {
    ok: true,
    status: res.status,
    schema_version: res.schema_version,
    sheets_verified: res.sheets_verified,
    sheets_service_enabled: res.sheets_service_enabled,
  };
}
