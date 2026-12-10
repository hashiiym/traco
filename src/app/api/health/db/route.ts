import { NextRequest } from "next/server";
import { resolveAuthenticatedIdentity } from "@/lib/auth/auth";
import {
  formatDatabaseConfigDiagnosticMessage,
  getSafeEnvDiagnostics,
} from "@/lib/config/env";
import { verifyAppsScriptGatewayConnectivity } from "@/lib/google-sheets/apps-script-gateway";
import { verifyGoogleSheetsConnectivity } from "@/lib/google-sheets/client";
import { LocalJsonRepository } from "@/lib/repositories/local-repository";
import { TracoService } from "@/lib/repositories/service";
import { enforceApiRateLimit, handleApiError, privateJson } from "@/lib/security/api-utils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    // 1. Authenticate & enforce ALLOWED_EMAIL independently of repository initialization
    const identity = await resolveAuthenticatedIdentity();
    enforceApiRateLimit(req, `health:db:${identity.clerkUserId}`);

    // 2. Validate server environment variables independently of Sheets/Apps Script init
    const diagnostics = getSafeEnvDiagnostics();
    const isProd =
      process.env.NODE_ENV === "production" ||
      process.env.VERCEL_ENV === "production";

    const useLocalDevStore =
      !isProd &&
      process.env.VERCEL !== "1" &&
      process.env.TRACO_DEV_MODE === "true" &&
      (!diagnostics.sheets_read_ready || !diagnostics.apps_script_ready);

    if (useLocalDevStore) {
      const repo = new LocalJsonRepository();
      const service = new TracoService(repo);
      const user = await service.ensureClerkUserIdentity({
        clerk_user_id: identity.clerkUserId,
        email: identity.email,
        display_name: identity.displayName,
        google_subject: identity.googleSubject,
      });
      const snapshot = await service.getSnapshot();
      return privateJson({
        ok: true,
        mode: "local_dev",
        env: diagnostics,
        invalid_or_missing_keys: diagnostics.invalid_or_missing_keys,
        missing_keys: diagnostics.missing_keys,
        invalid_keys: diagnostics.invalid_keys,
        local_store: {
          ok: true,
          user_wallets: snapshot.wallets.filter((w) => w.user_id === user.user_id).length,
          user_transactions: snapshot.transactions.filter(
            (t) => t.user_id === user.user_id
          ).length,
        },
      });
    }

    // 3. Check Google Sheets & Apps Script connectivity independently whenever each config is valid
    let sheetsStatus: {
      ok: boolean;
      sheets_verified?: number;
      schema_version?: string;
      error?: string;
    };
    if (!diagnostics.sheets_read_ready) {
      const missingSheets = diagnostics.database_missing_keys.filter((k) =>
        k.startsWith("GOOGLE_")
      );
      const invalidSheets = diagnostics.database_invalid_keys.filter((k) =>
        k.startsWith("GOOGLE_")
      );
      sheetsStatus = {
        ok: false,
        error: `Google Sheets env incomplete.${missingSheets.length ? ` Missing: ${missingSheets.join(", ")}.` : ""}${invalidSheets.length ? ` Invalid: ${invalidSheets.join(", ")}.` : ""}`,
      };
    } else {
      try {
        sheetsStatus = await verifyGoogleSheetsConnectivity();
      } catch (err) {
        sheetsStatus = {
          ok: false,
          error: err instanceof Error ? err.message : "Google Sheets check failed",
        };
      }
    }

    let gatewayStatus: { ok: boolean; status?: string; error?: string };
    if (!diagnostics.apps_script_ready) {
      const missingScript = diagnostics.database_missing_keys.filter((k) =>
        k.startsWith("APPS_SCRIPT_")
      );
      const invalidScript = diagnostics.database_invalid_keys.filter((k) =>
        k.startsWith("APPS_SCRIPT_")
      );
      gatewayStatus = {
        ok: false,
        error: `Apps Script env incomplete.${missingScript.length ? ` Missing: ${missingScript.join(", ")}.` : ""}${invalidScript.length ? ` Invalid: ${invalidScript.join(", ")}.` : ""}`,
      };
    } else {
      try {
        gatewayStatus = await verifyAppsScriptGatewayConnectivity();
      } catch (err) {
        gatewayStatus = {
          ok: false,
          error: err instanceof Error ? err.message : "Apps Script gateway check failed",
        };
      }
    }

    const configReady =
      diagnostics.sheets_read_ready && diagnostics.apps_script_ready;
    const ok = configReady && sheetsStatus.ok && gatewayStatus.ok;

    return privateJson(
      {
        ok,
        ...(configReady ? {} : { code: "MISSING_CONFIGURATION" }),
        ...(configReady
          ? {}
          : { error: formatDatabaseConfigDiagnosticMessage(diagnostics) }),
        mode: "google_sheets",
        env: diagnostics,
        invalid_or_missing_keys: diagnostics.invalid_or_missing_keys,
        missing_keys: diagnostics.missing_keys,
        invalid_keys: diagnostics.invalid_keys,
        sheets: sheetsStatus,
        apps_script: gatewayStatus,
      },
      ok ? 200 : 503
    );
  } catch (err) {
    return handleApiError(err);
  }
}
