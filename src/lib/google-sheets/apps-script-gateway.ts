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
  message?: string;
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

      const json = (await response.json()) as GatewayResponse;
      if (!response.ok || !json.ok) {
        throw new Error(
          json.message || `Write gateway rejected operation (HTTP ${response.status})`
        );
      }

      return json;
    } catch (err) {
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
}> {
  const res = await postSignedToGateway(
    {
      action: "ping",
      operation_id: `ping_${randomUUID()}`,
    },
    2
  );
  return { ok: res.ok, status: res.status };
}
