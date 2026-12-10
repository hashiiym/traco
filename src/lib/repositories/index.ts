import { GoogleSheetsRepository } from "./sheets-repository";
import { LocalJsonRepository } from "./local-repository";
import {
  formatDatabaseConfigDiagnosticMessage,
  getSafeEnvDiagnostics,
} from "@/lib/config/env";
import { MissingConfigurationError } from "@/lib/security/errors";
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
    const diag = getSafeEnvDiagnostics();
    throw new MissingConfigurationError(
      formatDatabaseConfigDiagnosticMessage(diag)
    );
  }

  cachedRepo = new LocalJsonRepository();
  return cachedRepo;
}
