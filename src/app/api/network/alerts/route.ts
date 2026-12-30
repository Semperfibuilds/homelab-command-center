// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import {
  isAuthenticatedRequest,
  isSameOriginRequest,
  NO_STORE_HEADERS,
} from "@/lib/auth";
import { acknowledgeNetworkAlert, muteDeviceAlerts } from "@/lib/network-store";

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

  let body: { action?: unknown; alertId?: unknown; deviceId?: unknown; minutes?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (body.action === "ack" && typeof body.alertId === "string") {
    acknowledgeNetworkAlert(body.alertId);
    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  }

  if (body.action === "mute" && typeof body.deviceId === "string") {
    const minutes = typeof body.minutes === "number" ? body.minutes : 60;
    const mutedUntil = muteDeviceAlerts(body.deviceId, minutes);
    return NextResponse.json({ ok: true, mutedUntil }, { headers: NO_STORE_HEADERS });
  }

  return NextResponse.json(
    { error: "Unsupported alert action" },
    { status: 400, headers: NO_STORE_HEADERS },
  );
}
