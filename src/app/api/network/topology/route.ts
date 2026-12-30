// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import {
  isAuthenticatedRequest,
  isSameOriginRequest,
  NO_STORE_HEADERS,
} from "@/lib/auth";
import { saveTopologyLayout } from "@/lib/network-store";
import type { TopologyPosition } from "@/lib/types";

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

  let body: { positions?: unknown; expectedRevision?: unknown } = {};
  try {
    body = (await request.json()) as { positions?: unknown; expectedRevision?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (!body.positions || typeof body.positions !== "object" || Array.isArray(body.positions)) {
    return NextResponse.json(
      { error: "positions object is required" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const expectedRevision =
    typeof body.expectedRevision === "number" ? body.expectedRevision : undefined;

  const result = saveTopologyLayout(
    body.positions as Record<string, TopologyPosition>,
    expectedRevision,
  );
  if (!result.ok) {
    return NextResponse.json(
      result.layout
        ? { error: result.error, layout: result.layout }
        : { error: result.error },
      { status: result.status, headers: NO_STORE_HEADERS },
    );
  }
  return NextResponse.json(result, { headers: NO_STORE_HEADERS });
}
