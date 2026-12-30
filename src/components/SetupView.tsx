// SPDX-License-Identifier: MIT
"use client";

import {
  Check,
  Clipboard,
  Eye,
  EyeOff,
  Network,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { useState } from "react";
import type { LanDeviceConfig } from "@/lib/config-store";
import type { TailscaleDetection } from "@/lib/types";

export interface SetupApiResponse {
  config: {
    demoMode: boolean;
    forceDemoBots: boolean;
    ollamaUrl: string;
    tailscaleTailnet: string;
    webhookUrl: string;
    workspaceChatUrl: string;
    workspaceDocsUrl: string;
    assistantLaunchUrl: string;
    lanDevices?: LanDeviceConfig[];
    deviceLabels?: Record<string, string>;
  };
  tailscale: TailscaleDetection;
  auth: {
    passphraseSource: string;
    ingestTokenSource: string;
    ingestTokenPreview: string;
    ingestToken?: string;
  };
  bots: {
    hasLiveIngest: boolean;
    lastSyncedAt: string | null;
    botCount: number;
  };
}

type AssistantTab = "curl" | "grok" | "chatgpt" | "claude" | "gemini" | "local";

export function SetupView({
  data,
  onReload,
}: {
  data: SetupApiResponse | null;
  onReload: () => void;
}) {
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [assistantTab, setAssistantTab] = useState<AssistantTab>("curl");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [assistantDraft, setAssistantDraft] = useState<string | null>(null);
  const [ollamaDraft, setOllamaDraft] = useState<string | null>(null);
  const [webhookDraft, setWebhookDraft] = useState<string | null>(null);
  const [workspaceChatDraft, setWorkspaceChatDraft] = useState<string | null>(null);
  const [workspaceDocsDraft, setWorkspaceDocsDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusIsError, setStatusIsError] = useState(false);

  const assistantTemplate = assistantDraft ?? data?.config.assistantLaunchUrl ?? "";
  const ollamaUrl = ollamaDraft ?? data?.config.ollamaUrl ?? "http://127.0.0.1:11434";
  const webhookUrl = webhookDraft ?? data?.config.webhookUrl ?? "";
  const workspaceChatUrl = workspaceChatDraft ?? data?.config.workspaceChatUrl ?? "";
  const workspaceDocsUrl = workspaceDocsDraft ?? data?.config.workspaceDocsUrl ?? "";
  const lanDevices = data?.config.lanDevices ?? [];
  const deviceLabelEntries = Object.entries(data?.config.deviceLabels ?? {});

  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:3847";
  const endpoint = `${origin}/api/bots/ingest`;
  const tokenDisplay = revealedToken || "<YOUR_BOT_INGEST_TOKEN>";

  async function revealToken() {
    if (revealedToken) {
      setRevealedToken(null);
      return;
    }
    const res = await fetch("/api/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reveal_ingest_token" }),
      cache: "no-store",
    });
    if (!res.ok) return;
    const payload = (await res.json()) as { ok?: boolean; ingestToken?: string };
    if (payload.ingestToken) setRevealedToken(payload.ingestToken);
  }

  async function rotateToken() {
    setStatusMsg(null);
    setStatusIsError(false);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rotateIngestToken" }),
      });
      if (!res.ok) {
        setStatusIsError(true);
        setStatusMsg(`Failed to rotate token (HTTP ${res.status}).`);
        return;
      }
      const payload = (await res.json()) as { ok?: boolean; ingestToken?: string };
      if (payload.ingestToken) {
        setRevealedToken(payload.ingestToken);
        setStatusMsg("Bot ingest token rotated. Update your scheduled assistant routines.");
        onReload();
      } else {
        setStatusIsError(true);
        setStatusMsg("Failed to rotate token.");
      }
    } catch {
      setStatusIsError(true);
      setStatusMsg("Could not reach server to rotate token.");
    }
  }

  async function toggleDemo(nextDemo: boolean) {
    setSaving(true);
    setStatusMsg(null);
    setStatusIsError(false);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demoMode: nextDemo }),
      });
      if (!res.ok) {
        let errMsg = `Failed to switch mode (HTTP ${res.status}).`;
        try {
          const payload = (await res.json()) as { error?: string };
          if (payload.error) errMsg = payload.error;
        } catch {
          // Ignore non-JSON error body
        }
        setStatusIsError(true);
        setStatusMsg(errMsg);
        return;
      }
      setStatusMsg(nextDemo ? "Switched to Demo Mode." : "Switched to Live Mode.");
      onReload();
    } catch {
      setStatusIsError(true);
      setStatusMsg("Could not reach server to update mode.");
    } finally {
      setSaving(false);
    }
  }

  async function savePreferences() {
    setSaving(true);
    setStatusMsg(null);
    setStatusIsError(false);
    try {
      const payloadBody: Record<string, string> = {
        assistantLaunchUrl: assistantTemplate,
        webhookUrl,
        workspaceChatUrl,
        workspaceDocsUrl,
      };
      if (ollamaDraft !== null) {
        payloadBody.ollamaUrl = ollamaDraft;
      }
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadBody),
      });
      const payload = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setStatusIsError(true);
        setStatusMsg(payload.error || "Failed to save preferences.");
      } else {
        setAssistantDraft(null);
        setOllamaDraft(null);
        setWebhookDraft(null);
        setWorkspaceChatDraft(null);
        setWorkspaceDocsDraft(null);
        setStatusMsg("Setup preferences saved.");
        onReload();
      }
    } catch {
      setStatusIsError(true);
      setStatusMsg("Could not reach server to save preferences.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleForceDemoBots(nextValue: boolean) {
    setSaving(true);
    setStatusMsg(null);
    setStatusIsError(false);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceDemoBots: nextValue }),
      });
      if (!res.ok) {
        let errMsg = `Failed to update demo bots setting (HTTP ${res.status}).`;
        try {
          const payload = (await res.json()) as { error?: string };
          if (payload.error) errMsg = payload.error;
        } catch {
          // Ignore non-JSON error body
        }
        setStatusIsError(true);
        setStatusMsg(errMsg);
        return;
      }
      setStatusMsg(
        nextValue
          ? "Previewing demo bots in the 3D office while keeping your network mode."
          : "Disabled forced demo bots preview.",
      );
      onReload();
    } catch {
      setStatusIsError(true);
      setStatusMsg("Could not reach server to update demo bots setting.");
    } finally {
      setSaving(false);
    }
  }

  async function copy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore
    }
  }

  const snippets: Record<AssistantTab, { title: string; body: string }> = {
    curl: {
      title: "cURL / Cron / Webhook JSON Push",
      body: `curl -X POST "${endpoint}" \\
  -H "Authorization: Bearer ${tokenDisplay}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "schemaVersion": "1.0",
    "generatedAt": "'"$(date -u +%Y-%m-%dT%H:%M:%SZ)"'",
    "bots": [
      {
        "id": "bot-ops-01",
        "name": "Ops Coordinator",
        "division": "command",
        "title": "Daily summary & fleet triage",
        "status": "working",
        "completionPct": 78,
        "currentActivity": "Reviewing overnight build status"
      }
    ]
  }'`,
    },
    grok: {
      title: "Grok Bot / Autonomous Routine Prompt",
      body: `Create a recurring routine (every 15 minutes) that collects the live status of my active bots and sends an HTTPS POST to ${endpoint} with header "Authorization: Bearer ${tokenDisplay}" and Content-Type "application/json". Use schemaVersion "1.0" with a "bots" array where each bot has id, name, division (command | engineering | operations | analytics | sentinel | studio), title, status (working | idle | waiting_on_human | communicating | paused), completionPct, currentActivity, and alertsForHuman. Include any decisions waiting on me in "needsYou" and recent handoffs in "mailbox".`,
    },
    chatgpt: {
      title: "ChatGPT Tasks / Custom GPT Action Prompt",
      body: `Set up a Custom GPT Action or scheduled task targeting POST ${endpoint} using Bearer token authentication (${tokenDisplay}). Send a JSON payload matching schemaVersion "1.0" with my bots array (id, name, division, title, status, currentActivity, completionPct) and optional needsYou/mailbox arrays whenever my agents finish a run.`,
    },
    claude: {
      title: "Claude Code / MCP Scheduled Task Prompt",
      body: `Configure a Claude hook or scheduled MCP script that posts our current agent statuses to ${endpoint} with Authorization: Bearer ${tokenDisplay}. Format the body using Homelab Command Center Bot Ingest Schema v1.0 (schemaVersion, generatedAt, bots[], needsYou[], mailbox[]).`,
    },
    gemini: {
      title: "Gemini Gem / Workflow Webhook Prompt",
      body: `At the end of each workflow run, send a JSON status summary to POST ${endpoint} with Authorization header "Bearer ${tokenDisplay}". Populate schemaVersion "1.0" and a bots array listing each agent's id, name, division, title, status, and currentActivity.`,
    },
    local: {
      title: "Local Models (Ollama / Python / Node) Script",
      body: `python3 -c '
import json, urllib.request, datetime
payload = {
  "schemaVersion": "1.0",
  "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
  "bots": [{"id":"local-llama","name":"Local Analyst","division":"analytics","title":"Local Ollama runner","status":"working","completionPct":64,"currentActivity":"Summarizing logs"}]
}
req = urllib.request.Request("${endpoint}", data=json.dumps(payload).encode(), headers={"Authorization":"Bearer ${tokenDisplay}","Content-Type":"application/json"})
print(urllib.request.urlopen(req).read().decode())
'`,
    },
  };

  return (
    <div className="scrollbar-thin flex h-full flex-col gap-4 overflow-y-auto p-1" data-testid="setup-view">
      <section className="glass-panel rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg font-semibold">Setup & Connections</h1>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Connect Tailscale, toggle Demo vs Live mode, manage bot ingest tokens, and install the mobile PWA.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void toggleDemo(true)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                data?.config.demoMode
                  ? "bg-amber-400 text-slate-950"
                  : "chip-surface text-[var(--text-soft)]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Demo Mode
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void toggleDemo(false)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                data && !data.config.demoMode
                  ? "bg-emerald-400 text-slate-950"
                  : "chip-surface text-[var(--text-soft)]"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Live Mode
            </button>
          </div>
        </div>

        <label className="chip-surface mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-xs">
          <div>
            <div className="font-medium text-[var(--text-soft)]">
              Preview demo bots in 3D office (<code className="font-mono">forceDemoBots</code>)
            </div>
            <div className="text-[11px] text-[var(--muted)]">
              Keep live Tailscale devices while previewing the fictional bot fleet.
            </div>
          </div>
          <input
            type="checkbox"
            data-testid="toggle-force-demo-bots"
            disabled={saving || !data}
            checked={Boolean(data?.config.forceDemoBots)}
            onChange={(e) => void toggleForceDemoBots(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
        </label>

        {statusMsg ? (
          <p
            role={statusIsError ? "alert" : "status"}
            className={`mt-3 rounded-xl px-3 py-2 text-xs ${
              statusIsError
                ? "border border-rose-400/35 bg-rose-500/15 text-rose-200"
                : "bg-emerald-500/15 text-emerald-200"
            }`}
          >
            {statusMsg}
          </p>
        ) : null}
      </section>

      <section className="glass-panel rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Network className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-display text-sm font-semibold">Tailscale Network Detection</h2>
          </div>
          <span className="chip-surface rounded-full px-3 py-1 font-mono text-[11px] text-[var(--accent)]">
            {data?.tailscale.connected
              ? `Connected (${data.tailscale.method})`
              : "Not detected locally"}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 text-xs md:grid-cols-3">
          <div className="chip-surface rounded-2xl p-3">
            <div className="text-[10px] uppercase text-[var(--muted)]">Tailnet</div>
            <div className="mt-1 font-mono font-medium">
              {data?.tailscale.tailnet || "Run on a Tailscale node"}
            </div>
          </div>
          <div className="chip-surface rounded-2xl p-3">
            <div className="text-[10px] uppercase text-[var(--muted)]">Tailscale Serve</div>
            <div className="mt-1 font-medium">
              {data?.tailscale.serveActive
                ? `Active (${data.tailscale.serveUrl || "private HTTPS"})`
                : "Run: tailscale serve --bg 3847"}
            </div>
          </div>
          <div className="chip-surface rounded-2xl p-3">
            <div className="text-[10px] uppercase text-[var(--muted)]">Public Funnel Check</div>
            <div
              className={`mt-1 font-medium ${
                data?.tailscale.funnelActive ? "text-rose-400" : "text-emerald-300"
              }`}
            >
              {data?.tailscale.funnelActive
                ? "Warning: Funnel active! Disable Funnel."
                : "Private only (Funnel off)"}
            </div>
          </div>
        </div>

        <p className="mt-3 text-xs text-[var(--muted)]">
          Zero-config auto-detection checks the local Tailscale daemon socket and CLI first. When running inside Docker without the host socket, you can set{" "}
          <code className="font-mono">TAILSCALE_API_KEY</code> or{" "}
          <code className="font-mono">TAILSCALE_OAUTH_CLIENT_ID</code> /{" "}
          <code className="font-mono">TAILSCALE_OAUTH_CLIENT_SECRET</code> in <code className="font-mono">.env</code>.
        </p>
      </section>

      <section className="glass-panel rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold">Bot Fleet Ingest Endpoint (v1.0)</h2>
            <p className="text-xs text-[var(--muted)]">
              Works with any AI assistant or automation runner. Push JSON snapshots whenever your bots update.
            </p>
          </div>
          <span className="chip-surface rounded-full px-3 py-1 font-mono text-[11px]">
            Live bots stored: {data?.bots.botCount ?? 0}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="chip-surface rounded-2xl p-3 text-xs">
            <div className="text-[10px] uppercase text-[var(--muted)]">Endpoint URL</div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <code className="truncate font-mono text-[var(--accent)]">{endpoint}</code>
              <button
                type="button"
                onClick={() => void copy("endpoint", endpoint)}
                className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 text-[11px]"
              >
                {copiedId === "endpoint" ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          <div className="chip-surface rounded-2xl p-3 text-xs">
            <div className="text-[10px] uppercase text-[var(--muted)]">Bearer Ingest Token</div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <code className="truncate font-mono">
                {revealedToken ?? data?.auth.ingestTokenPreview ?? "••••••••"}
              </code>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void revealToken()}
                  className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px]"
                >
                  {revealedToken ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {revealedToken ? "Hide" : "Reveal"}
                </button>
                <button
                  type="button"
                  onClick={() => void rotateToken()}
                  className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px]"
                >
                  <RefreshCw className="h-3 w-3" />
                  Rotate
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5 text-xs">
          {(
            [
              ["curl", "cURL / Webhook"],
              ["grok", "Grok Bot"],
              ["chatgpt", "ChatGPT"],
              ["claude", "Claude"],
              ["gemini", "Gemini"],
              ["local", "Local / Ollama"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setAssistantTab(id)}
              className={`rounded-full px-3 py-1 transition ${
                assistantTab === id
                  ? "bg-[var(--accent)] font-semibold text-slate-950"
                  : "chip-surface text-[var(--text-soft)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-3 rounded-2xl border border-white/10 bg-black/55 p-3">
          <div className="flex items-center justify-between gap-2 pb-2 text-xs">
            <span className="font-semibold text-[var(--text-soft)]">
              {snippets[assistantTab].title}
            </span>
            <button
              type="button"
              onClick={() => void copy(assistantTab, snippets[assistantTab].body)}
              className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] hover:bg-white/20"
            >
              {copiedId === assistantTab ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Clipboard className="h-3 w-3" />
              )}
              {copiedId === assistantTab ? "Copied" : "Copy Snippet"}
            </button>
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-emerald-200/95">
            {snippets[assistantTab].body}
          </pre>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="glass-panel rounded-3xl p-5">
          <h2 className="font-display text-sm font-semibold">Optional Integrations</h2>
          <div className="mt-3 space-y-3 text-xs">
            <label className="block">
              <span className="text-[var(--muted)]">
                Assistant Launch URL Template (optional, supports {"{bot}"} and {"{prompt}"})
              </span>
              <input
                type="url"
                value={assistantTemplate}
                onChange={(e) => setAssistantDraft(e.target.value)}
                placeholder="https://assistant.example.com/?bot={bot}&q={prompt}"
                className="chip-surface mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[var(--muted)]">Local Ollama URL (optional)</span>
              <input
                type="url"
                value={ollamaUrl}
                onChange={(e) => setOllamaDraft(e.target.value)}
                placeholder="http://127.0.0.1:11434"
                className="chip-surface mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[var(--muted)]">
                Outbound Alert Webhook URL (optional, public HTTPS only — SSRF hardened)
              </span>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookDraft(e.target.value)}
                placeholder="https://hooks.example.com/alerts"
                className="chip-surface mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[var(--muted)]">
                Workspace Chat URL (optional, shown in Top Bar & Command Palette)
              </span>
              <input
                type="url"
                data-testid="workspace-chat-url-input"
                value={workspaceChatUrl}
                onChange={(e) => setWorkspaceChatDraft(e.target.value)}
                placeholder="https://chat.example.com"
                className="chip-surface mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs outline-none"
              />
            </label>
            <label className="block">
              <span className="text-[var(--muted)]">
                Workspace Docs / Runbooks URL (optional, shown in Top Bar & Command Palette)
              </span>
              <input
                type="url"
                data-testid="workspace-docs-url-input"
                value={workspaceDocsUrl}
                onChange={(e) => setWorkspaceDocsDraft(e.target.value)}
                placeholder="https://docs.example.com"
                className="chip-surface mt-1 w-full rounded-xl px-3 py-2 font-mono text-xs outline-none"
              />
            </label>
            <button
              type="button"
              disabled={saving}
              onClick={() => void savePreferences()}
              className="rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-slate-950"
            >
              Save Preferences
            </button>
          </div>
        </section>

        <section className="glass-panel rounded-3xl p-5">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-display text-sm font-semibold">Install on Phone & Tablet (PWA)</h2>
          </div>
          <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-xs text-[var(--text-soft)]">
            <li>
              Expose this server privately on your tailnet with{" "}
              <code className="font-mono text-[var(--accent)]">tailscale serve --bg 3847</code> (automatic HTTPS).
            </li>
            <li>
              Open your private <code className="font-mono">https://&lt;host&gt;.&lt;tailnet&gt;.ts.net</code> URL on your phone.
            </li>
            <li>
              <strong>iPhone / iPad (Safari):</strong> Tap Share → <em>Add to Home Screen</em>.
            </li>
            <li>
              <strong>Android (Chrome):</strong> Tap the menu → <em>Install app</em>.
            </li>
          </ol>
        </section>
      </div>

      <section className="glass-panel rounded-3xl p-5" data-testid="lan-and-labels-summary">
        <h2 className="font-display text-sm font-semibold">LAN Devices & Custom Device Labels</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Read-only summary of <code className="font-mono">lanDevices</code> and{" "}
          <code className="font-mono">deviceLabels</code> loaded from{" "}
          <code className="font-mono">DATA_DIR/config.json</code>.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
          <div className="chip-surface rounded-2xl p-3">
            <div className="text-[10px] uppercase text-[var(--muted)]">
              LAN Devices ({lanDevices.length})
            </div>
            {lanDevices.length === 0 ? (
              <p className="mt-1.5 text-[var(--muted)]">None configured.</p>
            ) : (
              <ul className="mt-1.5 space-y-1">
                {lanDevices.map((dev) => (
                  <li key={dev.id} className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{dev.name}</span>
                    <code className="shrink-0 font-mono text-[11px] text-[var(--muted)]">
                      {dev.ip} · {dev.kind}
                    </code>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="chip-surface rounded-2xl p-3">
            <div className="text-[10px] uppercase text-[var(--muted)]">
              Device Label Overrides ({deviceLabelEntries.length})
            </div>
            {deviceLabelEntries.length === 0 ? (
              <p className="mt-1.5 text-[var(--muted)]">None configured.</p>
            ) : (
              <ul className="mt-1.5 space-y-1">
                {deviceLabelEntries.map(([id, label]) => (
                  <li key={id} className="flex items-center justify-between gap-2">
                    <code className="truncate font-mono text-[11px] text-[var(--muted)]">{id}</code>
                    <span className="truncate font-medium">{label}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
