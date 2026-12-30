// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import {
  isAuthenticatedRequest,
  isFunnelRequest,
  isSameOriginRequest,
  NO_STORE_HEADERS,
  readCookie,
  revokeAllDashboardSessions,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth";
import {
  revokeAllTerminalSessions,
  revokeTerminalSession,
  TERMINAL_COOKIE,
} from "@/lib/terminal-auth";

export async function POST(request: Request) {
  if (isFunnelRequest(request)) {
    return NextResponse.json(
      { error: "Public Tailscale Funnel access is permanently blocked." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin request denied" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  if (isAuthenticatedRequest(request)) {
    revokeAllDashboardSessions();
    revokeAllTerminalSessions();
  } else {
    revokeTerminalSession(readCookie(request, TERMINAL_COOKIE));
  }

  const clearCookieOpts = { ...sessionCookieOptions(request), maxAge: 0 };
  const res = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  res.cookies.set(SESSION_COOKIE, "", clearCookieOpts);
  res.cookies.set(TERMINAL_COOKIE, "", clearCookieOpts);
  return res;
}
