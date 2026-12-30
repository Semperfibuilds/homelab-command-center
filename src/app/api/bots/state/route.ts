// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import { isAuthenticatedRequest, NO_STORE_HEADERS } from "@/lib/auth";
import { getBotsStateResponse } from "@/lib/bots-store";

export async function GET(request: Request) {
  if (!isAuthenticatedRequest(request)) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  return NextResponse.json(getBotsStateResponse(), { headers: NO_STORE_HEADERS });
}
