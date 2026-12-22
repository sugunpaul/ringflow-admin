import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "rf_ws_session"; // lib/auth/session.ts

/**
 * Optimistic redirect only: visitors without a workspace session cookie are
 * sent to /login before /app renders. The cookie is NOT trusted here; every
 * page, Server Action and Route Handler validates the session against the
 * database and re-checks organization membership on the server.
 *
 * Guest pages (/login) are not redirected on cookie presence, because a
 * stale cookie would bounce between /login and /app.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/") return NextResponse.redirect(new URL(hasSession ? "/app/dashboard" : "/login", request.url));
  if ((pathname === "/app" || pathname.startsWith("/app/")) && !hasSession) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(pathname + search)}`, request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/app", "/app/:path*"],
};
