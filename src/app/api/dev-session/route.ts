import { NextRequest, NextResponse } from "next/server";
import {
  authorizeAccountAccess,
  isLocalDevAuthEnabled,
  LOCAL_DEV_COOKIE_NAME,
  signLocalDevCookiePayload,
} from "@/lib/auth/auth";
import { normalizeEmail } from "@/lib/utils/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Local E2E / development session helper.
 * Permanently disabled (HTTP 404) in production, on Vercel, or whenever Clerk is configured.
 */
export async function POST(req: NextRequest) {
  if (!isLocalDevAuthEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    name?: string;
  };
  const email = normalizeEmail(body.email);
  const name = String(body.name ?? "Traco Student").trim() || "Traco Student";

  const decision = authorizeAccountAccess({
    email,
    provider: "local-dev",
    emailVerified: true,
  });

  if (!decision.authorized) {
    return NextResponse.json(
      { error: "Sign-in rejected. Check ALLOWED_EMAIL configuration.", reason: decision.reason },
      { status: 403 }
    );
  }

  const token = signLocalDevCookiePayload({
    email: decision.normalizedEmail,
    name,
  });

  const res = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
  res.cookies.set(LOCAL_DEV_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: false,
  });
  return res;
}

export async function DELETE() {
  if (!isLocalDevAuthEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const res = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
  res.cookies.delete(LOCAL_DEV_COOKIE_NAME);
  return res;
}
