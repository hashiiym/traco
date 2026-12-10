import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  AppsScriptGatewayError,
  DatabaseConnectivityError,
  ForbiddenAccountError,
  MissingConfigurationError,
  UnauthorizedError,
  UserInitializationError,
} from "@/lib/security/errors";
import { SheetsQuotaError } from "@/lib/google-sheets/client";
import {
  DomainConflictError,
  DomainNotFoundError,
  DomainValidationError,
} from "@/lib/repositories/service";
import { checkRateLimit, RateLimitExceededError } from "./rate-limit";

const PRIVATE_CACHE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export function privateJson(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: PRIVATE_CACHE_HEADERS,
  });
}

export function assertSameOriginMutation(req: NextRequest): void {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;

  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!origin || !host) return; // Non-browser clients / server tests

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new DomainValidationError("Invalid request Origin header");
  }

  if (originHost !== host) {
    throw new ForbiddenAccountError("Cross-origin mutation rejected");
  }
}

export function enforceApiRateLimit(req: NextRequest, scopeKey: string): void {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";
  checkRateLimit(`${scopeKey}:${ip}`, 150, 60_000);
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof UnauthorizedError) {
    return privateJson({ error: err.message, code: err.code }, 401);
  }
  if (err instanceof ForbiddenAccountError) {
    return privateJson(
      { error: err.message, code: err.code, reason: err.reason },
      403
    );
  }
  if (
    err instanceof MissingConfigurationError ||
    err instanceof DatabaseConnectivityError ||
    err instanceof AppsScriptGatewayError ||
    err instanceof UserInitializationError
  ) {
    return privateJson({ error: err.message, code: err.code }, 503);
  }
  if (err instanceof RateLimitExceededError) {
    return privateJson({ error: err.message }, 429);
  }
  if (err instanceof SheetsQuotaError) {
    return privateJson({ error: err.message }, 429);
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return privateJson(
      {
        error: first?.message || "Invalid input",
        issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      400
    );
  }
  if (err instanceof DomainValidationError) {
    return privateJson({ error: err.message }, 400);
  }
  if (err instanceof DomainNotFoundError) {
    return privateJson({ error: err.message }, 404);
  }
  if (err instanceof DomainConflictError) {
    return privateJson({ error: err.message }, 409);
  }

  console.error("[Traco API Error]", err instanceof Error ? err.message : "Unknown error");
  return privateJson(
    {
      error:
        err instanceof Error
          ? err.message
          : "A temporary error occurred. Your recorded balances have not been changed.",
    },
    503
  );
}
