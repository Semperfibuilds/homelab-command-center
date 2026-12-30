// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import {
  isAuthenticatedRequest,
  isSameOriginRequest,
  NO_STORE_HEADERS,
} from "@/lib/auth";
import { getNetworkState } from "@/lib/network-store";
import { pingIpAddress } from "@/lib/tailscale";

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

  let body: { deviceId?: unknown } = {};
  try {
    body = (await request.json()) as { deviceId?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  if (!deviceId) {
    return NextResponse.json(
      { error: "deviceId is required" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const state = await getNetworkState();
  const device = state.devices.find((d) => d.id === deviceId);
  if (!device) {
    return NextResponse.json(
      { error: "Device not found in current inventory" },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  if (state.source === "demo") {
    return NextResponse.json(
      {
        ok: true,
        deviceId: device.id,
        reachable: device.online,
        latencyMs: device.online ? (device.latencyMs ?? 2.4) : null,
        simulated: true,
      },
      { headers: NO_STORE_HEADERS },
    );
  }

  if (!device.ip) {
    return NextResponse.json(
      { error: "Device has no pingable IP address" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const result = await pingIpAddress(device.ip);
  return NextResponse.json(
    {
      ok: true,
      deviceId: device.id,
      reachable: result.reachable,
      latencyMs: result.latencyMs,
      simulated: false,
    },
    { headers: NO_STORE_HEADERS },
  );
}
