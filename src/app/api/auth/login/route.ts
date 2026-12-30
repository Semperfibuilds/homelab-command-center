// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import {
  checkLoginRateLimit,
  createSessionToken,
  getAuthState,
  isSameOriginRequest,
  NO_STORE_HEADERS,
  SESSION_COOKIE,
  sessionCookieOptions,
  verifyPassphrase,
} from "@/lib/auth";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin request denied" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const limit = checkLoginRateLimit(request);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait and try again." },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(limit.retryAfterSeconds),
        },
      },
    );
  }

  const auth = getAuthState();
  if (!auth.configured) {
    return NextResponse.json(
      { error: "Passphrase is not set yet. Complete first-run setup first." },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  let body: { passphrase?: unknown } = {};
  try {
    body = (await request.json()) as { passphrase?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const passphrase = typeof body.passphrase === "string" ? body.passphrase : "";
  if (!verifyPassphrase(passphrase)) {
    return NextResponse.json(
      { error: "Invalid passphrase" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const token = createSessionToken(auth.sessionSecret);
  const res = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(request));
  return res;
}
