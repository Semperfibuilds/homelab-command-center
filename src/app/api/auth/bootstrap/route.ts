// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import {
  bootstrapPassphrase,
  createSessionToken,
  getAuthState,
  isSameOriginRequest,
  NO_STORE_HEADERS,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin request denied" },
      { status: 403, headers: NO_STORE_HEADERS },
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
  const result = bootstrapPassphrase(passphrase);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error || "Unable to configure passphrase" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const auth = getAuthState();
  const token = createSessionToken(auth.sessionSecret);
  const res = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(request));
  return res;
}
