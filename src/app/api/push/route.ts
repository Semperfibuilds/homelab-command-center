// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import {
  isAuthenticatedRequest,
  isSameOriginRequest,
  NO_STORE_HEADERS,
} from "@/lib/auth";
import {
  getWebPushStatus,
  sendZeroPayloadPushWakeup,
  subscribeWebPush,
  unsubscribeWebPush,
} from "@/lib/web-push";

export async function GET(request: Request) {
  if (!isAuthenticatedRequest(request)) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  return NextResponse.json(getWebPushStatus(), { headers: NO_STORE_HEADERS });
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

  let body: { action?: unknown; endpoint?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (body.action === "test") {
    const res = await sendZeroPayloadPushWakeup();
    return NextResponse.json({ ok: true, ...res }, { headers: NO_STORE_HEADERS });
  }

  const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
  const result = await subscribeWebPush(endpoint);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  return NextResponse.json({ ok: true, status: result.status }, { headers: NO_STORE_HEADERS });
}

export async function DELETE(request: Request) {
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
  const status = unsubscribeWebPush();
  return NextResponse.json({ ok: true, status }, { headers: NO_STORE_HEADERS });
}
