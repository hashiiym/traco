import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { isClerkConfigured, isLocalDevAuthEnabled, isProductionRuntime } from "@/lib/auth/config";

const isPublicRoute = createRouteMatcher([
  "/",
  "/login(.*)",
  "/sign-up(.*)",
  "/sso-callback(.*)",
  "/offline",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/api/health/auth",
  "/api/dev-session",
]);

const isApiRoute = createRouteMatcher(["/api/(.*)"]);

const clerkHandler = clerkMiddleware(async (auth, req) => {
  if (isPublicRoute(req)) {
    return NextResponse.next();
  }

  const { userId } = await auth();
  if (!userId) {
    if (isApiRoute(req)) {
      return NextResponse.json(
        { error: "Authentication required", code: "UNAUTHORIZED" },
        {
          status: 401,
          headers: { "Cache-Control": "private, no-store, max-age=0" },
        }
      );
    }

    const loginUrl = new URL("/login", req.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
});

export default function proxy(req: NextRequest, event: NextFetchEvent) {
  if (!isClerkConfigured()) {
    if (isPublicRoute(req)) {
      return NextResponse.next();
    }

    // Local non-production Playwright/dev harness without Clerk keys falls through
    // to server route handlers, which still enforce local-dev cookie + ALLOWED_EMAIL.
    if (!isProductionRuntime() && isLocalDevAuthEnabled()) {
      return NextResponse.next();
    }

    if (isApiRoute(req)) {
      return NextResponse.json(
        {
          error: "Clerk authentication keys are missing or mismatched.",
          code: "MISSING_CONFIGURATION",
        },
        {
          status: 503,
          headers: { "Cache-Control": "private, no-store, max-age=0" },
        }
      );
    }

    return NextResponse.redirect(new URL("/login", req.url));
  }

  return clerkHandler(req, event);
}

export const config = {
  matcher: [
    // Skip Next.js internals and static files unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
    // Always run for Clerk frontend API proxy routes
    "/__clerk/(.*)",
  ],
};
