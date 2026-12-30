// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import {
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
  const res = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(request), maxAge: 0 });
  return res;
}
