// SPDX-License-Identifier: MIT
import { type NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  if (request.headers.has("tailscale-funnel-request")) {
    return NextResponse.json(
      { error: "Public Tailscale Funnel access is permanently blocked." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/:path*",
};
