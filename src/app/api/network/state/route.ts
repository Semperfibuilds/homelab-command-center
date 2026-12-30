// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import { isAuthenticatedRequest, NO_STORE_HEADERS } from "@/lib/auth";
import { getNetworkState } from "@/lib/network-store";

export async function GET(request: Request) {
  if (!isAuthenticatedRequest(request)) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const state = await getNetworkState();
  return NextResponse.json(state, { headers: NO_STORE_HEADERS });
}
