// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import {
  isAuthenticatedRequest,
  isSameOriginRequest,
  NO_STORE_HEADERS,
} from "@/lib/auth";
import { getRuntimeConfig } from "@/lib/config-store";
import { getSpeedTestHistory, runSpeedTest } from "@/lib/speedtest";

export async function GET(request: Request) {
  if (!isAuthenticatedRequest(request)) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  return NextResponse.json(getSpeedTestHistory(), { headers: NO_STORE_HEADERS });
}

export async function POST(request: Request) {
  if (!isAuthenticatedRequest(request)) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin request denied" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  let body: { mode?: unknown } = {};
  try {
    body = (await request.json()) as { mode?: unknown };
  } catch {
    body = {};
  }

  const mode = body.mode === "fiber" ? "fiber" : "quick";
  const config = getRuntimeConfig();
  const result = await runSpeedTest({ mode, demoMode: config.demoMode });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, retryAfterSec: result.retryAfterSec },
      { status: result.status, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(result, { headers: NO_STORE_HEADERS });
}
