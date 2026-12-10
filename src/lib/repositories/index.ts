import { GoogleSheetsRepository } from "./sheets-repository";
import { LocalJsonRepository } from "./local-repository";
import { getRealEnvValue } from "@/lib/utils/env";
import type { TracoRepository } from "./types";

export function isGoogleSheetsConfigured(): boolean {
  return Boolean(
    getRealEnvValue(process.env.GOOGLE_SHEET_ID) &&
      getRealEnvValue(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL) &&
      getRealEnvValue(process.env.GOOGLE_PRIVATE_KEY) &&
      getRealEnvValue(process.env.APPS_SCRIPT_URL) &&
      getRealEnvValue(process.env.APPS_SCRIPT_SIGNING_SECRET)
  );
}

let cachedRepo: TracoRepository | null = null;

export function getRepository(): TracoRepository {
  if (cachedRepo) return cachedRepo;

  if (isGoogleSheetsConfigured() && process.env.TRACO_DEV_MODE !== "true") {
    cachedRepo = new GoogleSheetsRepository();
    return cachedRepo;
  }

  if (process.env.NODE_ENV === "production" && !isGoogleSheetsConfigured()) {
    throw new Error(
      "Google Sheets and Apps Script credentials must be configured in production."
    );
  }

  cachedRepo = new LocalJsonRepository();
  return cachedRepo;
}
