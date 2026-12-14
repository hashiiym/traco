import fs from "fs";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  signGatewayPayload,
  verifyAppsScriptGatewayConnectivity,
} from "@/lib/google-sheets/apps-script-gateway";

const ORIG_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIG_ENV };
  vi.restoreAllMocks();
});

describe("Apps Script write gateway & non-mutating ping check", () => {
  it("computes deterministic HMAC-SHA256 signature and verifies non-mutating pong response", async () => {
    process.env.APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxTestDeploymentId/exec";
    process.env.APPS_SCRIPT_SIGNING_SECRET = "super-strong-test-hmac-secret-123";

    const sig = signGatewayPayload(
      "super-strong-test-hmac-secret-123",
      "1700000000",
      "nonce-abc",
      '{"action":"ping"}'
    );
    expect(sig).toMatch(/^[a-f0-9]{64}$/);

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          status: "pong",
          schema_version: "1.0.0",
          sheets_verified: 14,
          sheets_service_enabled: true,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await verifyAppsScriptGatewayConnectivity();
    expect(result).toEqual({
      ok: true,
      status: "pong",
      schema_version: "1.0.0",
      sheets_verified: 14,
      sheets_service_enabled: true,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, reqInit] = fetchSpy.mock.calls[0]!;
    const envelope = JSON.parse(String(reqInit?.body)) as {
      payload: string;
      timestamp: string;
      nonce: string;
      signature: string;
    };
    const parsedPayload = JSON.parse(envelope.payload) as { action: string };
    expect(parsedPayload.action).toBe("ping");
    expect(
      signGatewayPayload(
        "super-strong-test-hmac-secret-123",
        envelope.timestamp,
        envelope.nonce,
        envelope.payload
      )
    ).toBe(envelope.signature);
  });

  it("reports actionable error instead of JSON parse error when Apps Script returns 401 HTML", async () => {
    process.env.APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxBrokenId/exec";
    process.env.APPS_SCRIPT_SIGNING_SECRET = "super-strong-test-hmac-secret-123";

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("<!DOCTYPE html><html><head><title>Page not found</title></head></html>", {
        status: 401,
        headers: { "Content-Type": "text/html" },
      })
    );

    await expect(verifyAppsScriptGatewayConnectivity()).rejects.toThrow(
      /HTTP 401 HTML \(Page not found\).*Who has access: Anyone/i
    );
    // Deterministic 401 HTML does not waste retries
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("contains complete HMAC verification, LockService, atomic batchUpdate, and ping in Code.gs & appsscript.json", () => {
    const codeGs = fs.readFileSync(
      path.join(process.cwd(), "apps-script", "Code.gs"),
      "utf8"
    );
    const manifest = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "apps-script", "appsscript.json"), "utf8")
    ) as {
      dependencies?: { enabledAdvancedServices?: Array<{ userSymbol: string; serviceId: string; version: string }> };
      oauthScopes?: string[];
      webapp?: { executeAs: string; access: string };
    };

    expect(codeGs).toContain("function doGet(");
    expect(codeGs).toContain("function doPost(e)");
    expect(codeGs).toContain("Utilities.computeHmacSha256Signature");
    expect(codeGs).toContain("LockService.getScriptLock()");
    expect(codeGs).toContain('status: "pong"');
    expect(codeGs).toContain("OPTIONAL_V1_1_SHEETS");
    expect(codeGs).toContain("OPTIONAL_V1_2_SHEETS");
    expect(codeGs).toContain("SavingsTargets");
    expect(codeGs).toContain("SavingsGoals");
    expect(codeGs).toContain("GoalAllocations");
    expect(codeGs).toContain("Wishlist");
    expect(codeGs).toContain("Sheets.Spreadsheets.Values.batchUpdate");
    expect(codeGs).toContain("ensureSheetCapacity");

    expect(manifest.dependencies?.enabledAdvancedServices).toEqual([
      { userSymbol: "Sheets", serviceId: "sheets", version: "v4" },
    ]);
    expect(manifest.oauthScopes).toContain("https://www.googleapis.com/auth/spreadsheets");
    expect(manifest.webapp).toEqual({
      executeAs: "USER_DEPLOYING",
      access: "ANYONE_ANONYMOUS",
    });
  });
});
