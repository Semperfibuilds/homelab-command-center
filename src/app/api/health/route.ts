// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import { NO_STORE_HEADERS } from "@/lib/auth";

export async function GET() {
  return NextResponse.json(
    { ok: true, service: "homelab-command-center", version: "1.0.0" },
    { headers: NO_STORE_HEADERS },
  );
}
