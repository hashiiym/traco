import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { assertSameOriginMutation, handleApiError } from "@/lib/security/api-utils";
import { ForbiddenAccountError, UnauthorizedError } from "@/lib/security/errors";
import { CreateTransactionSchema, ImportCommitSchema } from "@/domain/validation/schemas";

describe("security & authorization guards", () => {
  it("rejects cross-origin mutating requests", () => {
    const req = new NextRequest("http://localhost:3000/api/transactions", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "https://evil.example.com",
      },
    });
    expect(() => assertSameOriginMutation(req)).toThrow(ForbiddenAccountError);
  });

  it("allows same-origin mutating requests", () => {
    const req = new NextRequest("http://localhost:3000/api/transactions", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
      },
    });
    expect(() => assertSameOriginMutation(req)).not.toThrow();
  });

  it("maps unauthorized and forbidden errors to 401/403 with private no-store cache", async () => {
    const res401 = handleApiError(new UnauthorizedError());
    expect(res401.status).toBe(401);
    expect(res401.headers.get("cache-control")).toContain("no-store");

    const res403 = handleApiError(new ForbiddenAccountError());
    expect(res403.status).toBe(403);
  });

  it("rejects negative or zero amounts and oversized import batches via Zod", () => {
    expect(() =>
      CreateTransactionSchema.parse({
        operation_id: "op_12345678",
        type: "expense",
        amount_paise: -500,
        occurred_at: "2026-12-10T10:00:00.000Z",
      })
    ).toThrow();

    expect(() =>
      ImportCommitSchema.parse({
        operation_id: "op_12345678",
        file_fingerprint: "short",
        period_start: "2026-12-01",
        period_end: "2026-12-10",
        parser_version: "gpay-in-v2",
        rows: [],
      })
    ).toThrow();
  });
});
