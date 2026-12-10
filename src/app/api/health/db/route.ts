import { NextRequest } from "next/server";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { getSafeEnvDiagnostics } from "@/lib/config/env";
import { verifyAppsScriptGatewayConnectivity } from "@/lib/google-sheets/apps-script-gateway";
import { verifyGoogleSheetsConnectivity } from "@/lib/google-sheets/client";
import { isGoogleSheetsConfigured } from "@/lib/repositories";
import { enforceApiRateLimit, handleApiError, privateJson } from "@/lib/security/api-utils";

export async function GET(req: NextRequest) {
  try {
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `health:db:${user.user_id}`);

    const diagnostics = getSafeEnvDiagnostics();
    const useSheets = isGoogleSheetsConfigured() && process.env.TRACO_DEV_MODE !== "true";

    if (!useSheets) {
      const snapshot = await service.getSnapshot();
      return privateJson({
        ok: true,
        mode: "local_dev",
        env: diagnostics,
        local_store: {
          ok: true,
          user_wallets: snapshot.wallets.filter((w) => w.user_id === user.user_id).length,
          user_transactions: snapshot.transactions.filter(
            (t) => t.user_id === user.user_id
          ).length,
        },
      });
    }

    let sheetsStatus: {
      ok: boolean;
      sheets_verified?: number;
      schema_version?: string;
      error?: string;
    };
    try {
      const res = await verifyGoogleSheetsConnectivity();
      sheetsStatus = res;
    } catch (err) {
      sheetsStatus = {
        ok: false,
        error: err instanceof Error ? err.message : "Google Sheets check failed",
      };
    }

    let gatewayStatus: { ok: boolean; status?: string; error?: string };
    try {
      const res = await verifyAppsScriptGatewayConnectivity();
      gatewayStatus = res;
    } catch (err) {
      gatewayStatus = {
        ok: false,
        error: err instanceof Error ? err.message : "Apps Script gateway check failed",
      };
    }

    const ok = sheetsStatus.ok && gatewayStatus.ok;
    return privateJson(
      {
        ok,
        mode: "google_sheets",
        env: diagnostics,
        sheets: sheetsStatus,
        apps_script: gatewayStatus,
      },
      ok ? 200 : 503
    );
  } catch (err) {
    return handleApiError(err);
  }
}
