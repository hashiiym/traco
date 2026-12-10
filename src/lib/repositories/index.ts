import { GoogleSheetsRepository } from "./sheets-repository";
import { LocalJsonRepository } from "./local-repository";
import { getSafeEnvDiagnostics } from "@/lib/config/env";
import type { TracoRepository } from "./types";

export function isGoogleSheetsConfigured(): boolean {
  const diag = getSafeEnvDiagnostics();
  return diag.sheets_read_ready && diag.apps_script_ready;
}

let cachedRepo: TracoRepository | null = null;

export function getRepository(): TracoRepository {
  if (cachedRepo) return cachedRepo;

  const isProd =
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production";

  if (isGoogleSheetsConfigured() && (isProd || process.env.TRACO_DEV_MODE !== "true")) {
    cachedRepo = new GoogleSheetsRepository();
    return cachedRepo;
  }

  if (isProd && !isGoogleSheetsConfigured()) {
    throw new Error(
      "Google Sheets and Apps Script credentials must be configured in production."
    );
  }

  cachedRepo = new LocalJsonRepository();
  return cachedRepo;
}
