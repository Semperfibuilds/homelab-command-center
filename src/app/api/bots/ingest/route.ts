import { NextResponse } from "next/server";
import { NO_STORE_HEADERS, verifyIngestRequest } from "@/lib/auth";
import { saveLiveBotsState } from "@/lib/bots-store";

const MAX_INGEST_BODY_BYTES = 2 * 1024 * 1024;

export async function POST(request: Request) {
  if (!verifyIngestRequest(request)) {
    return NextResponse.json(
      { error: "Invalid or missing Bearer ingest token" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > MAX_INGEST_BODY_BYTES) {
    return NextResponse.json(
      { error: "Ingest payload exceeds 2 MB limit" },
      { status: 413, headers: NO_STORE_HEADERS },
    );
  }

  let body: unknown;
  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_INGEST_BODY_BYTES) {
      return NextResponse.json(
        { error: "Ingest payload exceeds 2 MB limit" },
        { status: 413, headers: NO_STORE_HEADERS },
      );
    }
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const saved = saveLiveBotsState(body);
    return NextResponse.json(
      {
        ok: true,
        syncedAt: saved.syncedAt,
        botCount: saved.state.bots.length,
        divisionCount: saved.state.divisions.length,
        needsYouCount: saved.state.needsYou.length,
        mailboxCount: saved.state.mailbox.length,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid bot ingest payload" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
}
