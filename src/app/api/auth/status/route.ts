// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import { getAuthState, isAuthenticatedRequest, NO_STORE_HEADERS } from "@/lib/auth";

export async function GET(request: Request) {
  const auth = getAuthState();
  return NextResponse.json(
    {
      authenticated: isAuthenticatedRequest(request),
      configured: auth.configured,
      needsBootstrap: auth.needsBootstrap,
    },
    { headers: NO_STORE_HEADERS },
  );
}
