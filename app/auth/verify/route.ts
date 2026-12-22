import { NextResponse, type NextRequest } from "next/server";
import { consumeToken } from "@/lib/auth/tokens";
import { markEmailVerified } from "@/lib/auth/users";

/** Email verification link: /auth/verify?token=… (single use, expires after 24 hours). */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  try {
    const used = await consumeToken(token, ["verify_email"]);
    if (!used) return NextResponse.redirect(new URL("/login?error=link", request.url));
    await markEmailVerified(used.userId);
    return NextResponse.redirect(new URL("/login?verified=1", request.url));
  } catch (error) {
    console.error("[auth] verify failed", error instanceof Error ? error.message : error);
    return NextResponse.redirect(new URL("/login?error=link", request.url));
  }
}
