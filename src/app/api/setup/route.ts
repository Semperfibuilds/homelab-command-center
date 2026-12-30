// SPDX-License-Identifier: MIT
import { NextResponse } from "next/server";
import {
  getAuthState,
  isAuthenticatedRequest,
  isFunnelRequest,
  isSameOriginRequest,
  maskSecret,
  NO_STORE_HEADERS,
  rotateIngestToken,
} from "@/lib/auth";
import { readStoredLiveBotsState } from "@/lib/bots-store";
import { getRuntimeConfig, updateRuntimeConfig } from "@/lib/config-store";
import { validateOllamaUrl, validateOutboundUrl } from "@/lib/ssrf";
import { detectTailscaleNetwork } from "@/lib/tailscale";

export async function GET(request: Request) {
  if (isFunnelRequest(request)) {
    return NextResponse.json(
      { error: "Public Tailscale Funnel access is permanently blocked." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
  if (!isAuthenticatedRequest(request)) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const config = getRuntimeConfig();
  const auth = getAuthState();
  const liveBots = readStoredLiveBotsState();
  const ts = await detectTailscaleNetwork(config.deviceLabels, config.tailscaleTailnet);

  return NextResponse.json(
    {
      config,
      tailscale: ts.detection,
      auth: {
        passphraseSource: auth.passphraseSource,
        ingestTokenSource: auth.ingestTokenSource,
        ingestTokenPreview: maskSecret(auth.ingestToken),
      },
      bots: {
        hasLiveIngest: Boolean(liveBots),
        lastSyncedAt: liveBots?.syncedAt ?? null,
        botCount: liveBots?.state.bots.length ?? 0,
      },
    },
    { headers: NO_STORE_HEADERS },
  );
}

export async function POST(request: Request) {
  if (isFunnelRequest(request)) {
    return NextResponse.json(
      { error: "Public Tailscale Funnel access is permanently blocked." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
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

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (body.action === "reveal_ingest_token") {
    const auth = getAuthState();
    return NextResponse.json(
      { ok: true, ingestToken: auth.ingestToken },
      { headers: NO_STORE_HEADERS },
    );
  }

  if (body.action === "rotateIngestToken") {
    const token = rotateIngestToken();
    return NextResponse.json(
      { ok: true, ingestToken: token, ingestTokenPreview: maskSecret(token) },
      { headers: NO_STORE_HEADERS },
    );
  }

  const patch: Record<string, unknown> = {};
  if (typeof body.demoMode === "boolean") patch.demoMode = body.demoMode;
  if (typeof body.forceDemoBots === "boolean") patch.forceDemoBots = body.forceDemoBots;
  if (typeof body.ollamaUrl === "string") {
    const submittedOllama = body.ollamaUrl.trim();
    const currentOllama = getRuntimeConfig().ollamaUrl.trim();
    // Skip re-validating an unchanged legacy value so unrelated settings remain editable.
    if (submittedOllama !== currentOllama) {
      const check = validateOllamaUrl(body.ollamaUrl);
      if (!check.ok || check.normalized === undefined) {
        return NextResponse.json(
          { error: `Ollama URL rejected: ${check.error}` },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
      patch.ollamaUrl = check.normalized;
    }
  }
  if (typeof body.tailscaleTailnet === "string") patch.tailscaleTailnet = body.tailscaleTailnet.trim();
  if (typeof body.workspaceChatUrl === "string") patch.workspaceChatUrl = body.workspaceChatUrl.trim();
  if (typeof body.workspaceDocsUrl === "string") patch.workspaceDocsUrl = body.workspaceDocsUrl.trim();
  if (typeof body.assistantLaunchUrl === "string") patch.assistantLaunchUrl = body.assistantLaunchUrl.trim();

  if (typeof body.webhookUrl === "string") {
    const trimmed = body.webhookUrl.trim();
    if (trimmed) {
      const check = await validateOutboundUrl(trimmed);
      if (!check.ok) {
        return NextResponse.json(
          { error: `Webhook URL rejected: ${check.error}` },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
    }
    patch.webhookUrl = trimmed;
  }

  const updated = updateRuntimeConfig(patch);
  return NextResponse.json({ ok: true, config: updated }, { headers: NO_STORE_HEADERS });
}
