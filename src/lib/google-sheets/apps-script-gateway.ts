import { createHmac, randomUUID } from "crypto";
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
  status: "committed" | "duplicate_operation" | "rejected";
  operation_id: string;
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

/**
 * Sends a signed, authenticated server-to-server mutation batch to the
 * Google Apps Script write gateway (protected by LockService).
 */
export async function commitViaAppsScriptGateway(
  payload: GatewayMutationPayload
): Promise<GatewayResponse> {
  const url = process.env.APPS_SCRIPT_URL;
  const secret = process.env.APPS_SCRIPT_SIGNING_SECRET;

  if (!url || !secret) {
    throw new Error("Apps Script write gateway environment variables are not configured.");
  }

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

  const bodyJson = JSON.stringify({
    ...payload,
    headers: SHEET_HEADERS,
  });

  const maxAttempts = 3;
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
          const delay = 300 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 150);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
      }

      const json = (await response.json()) as GatewayResponse;
      if (!response.ok || !json.ok) {
        throw new Error(json.message || `Write gateway rejected operation (${response.status})`);
      }

      return json;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        const delay = 300 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 150);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Failed to commit mutation via Apps Script gateway");
}
