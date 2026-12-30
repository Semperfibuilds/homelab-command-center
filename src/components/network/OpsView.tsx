// SPDX-License-Identifier: MIT
"use client";

import { Activity, Bell, Gauge, ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { NetworkState, SpeedTestEntry } from "@/lib/types";

function SpeedChart({ history }: { history: SpeedTestEntry[] }) {
  if (history.length === 0) {
    return (
      <div className="py-8 text-center text-xs text-[var(--muted)]">
        Run a Quick or Fiber speed test to start recording throughput history.
      </div>
    );
  }
  const w = 640;
  const h = 150;
  const maxVal = Math.max(
    100,
    ...history.map((r) => Math.max(r.downloadMbps, r.uploadMbps)),
  );
  const ptX = (i: number) =>
    history.length === 1 ? w / 2 : 30 + (i / (history.length - 1)) * (w - 60);
  const ptY = (v: number) => h - 22 - (v / maxVal) * (h - 40);

  const downPts = history.map((r, i) => `${ptX(i).toFixed(1)},${ptY(r.downloadMbps).toFixed(1)}`).join(" ");
  const upPts = history.map((r, i) => `${ptX(i).toFixed(1)},${ptY(r.uploadMbps).toFixed(1)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-36 w-full" role="img" aria-label="Speed test history">
      <polyline fill="none" stroke="var(--accent)" strokeWidth="2.4" points={downPts} />
      <polyline fill="none" stroke="var(--accent-2)" strokeWidth="2.4" points={upPts} />
      {history.map((r, i) => (
        <g key={r.id}>
          <circle cx={ptX(i)} cy={ptY(r.downloadMbps)} r="4" fill="var(--accent)">
            <title>Down: {r.downloadMbps} Mbps</title>
          </circle>
          <circle cx={ptX(i)} cy={ptY(r.uploadMbps)} r="4" fill="var(--accent-2)">
            <title>Up: {r.uploadMbps} Mbps (confirmed {r.confirmedUploadBytes} B)</title>
          </circle>
        </g>
      ))}
    </svg>
  );
}

export function OpsView({
  state,
  onRefresh,
}: {
  state: NetworkState;
  onRefresh: () => void;
}) {
  const [speedMode, setSpeedMode] = useState<"quick" | "fiber">("quick");
  const [running, setRunning] = useState(false);
  const [speedMsg, setSpeedMsg] = useState<string | null>(null);
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  const latest = state.speedTests[state.speedTests.length - 1] ?? null;

  async function runSpeed() {
    setRunning(true);
    setSpeedMsg(null);
    try {
      const res = await fetch("/api/ops/speedtest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: speedMode }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        entry?: SpeedTestEntry;
        error?: string;
      };
      if (!res.ok || !data.entry) {
        setSpeedMsg(data.error || "Speed test failed");
      } else {
        setSpeedMsg(
          `${data.entry.mode.toUpperCase()}: ${data.entry.downloadMbps}↓ / ${data.entry.uploadMbps}↑ Mbps (${data.entry.latencyMs} ms)${
            data.entry.simulated ? " · Demo Simulation" : ""
          }`,
        );
        onRefresh();
      }
    } catch {
      setSpeedMsg("Speed test request failed");
    } finally {
      setRunning(false);
    }
  }

function urlBase64ToUint8Array(base64UrlString: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64UrlString.length % 4)) % 4);
  const base64 = (base64UrlString + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

  async function enableWebPush() {
    setPushMsg(null);
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPushMsg("Web Push requires HTTPS (via Tailscale Serve) and a compatible browser.");
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushMsg("Notification permission was not granted.");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(state.push.publicKey),
      });
      const res = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setPushMsg(data.error || "Failed to register push subscription");
      } else {
        setPushMsg("Subscribed! Zero-payload alert wakeups are enabled.");
        onRefresh();
      }
    } catch (err) {
      setPushMsg(err instanceof Error ? err.message : "Could not enable Web Push");
    }
  }

  return (
    <div className="scrollbar-thin flex h-full flex-col gap-4 overflow-y-auto p-1">
      {/* Internet Speed Test */}
      <section className="glass-panel rounded-3xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h2 className="font-display text-base font-semibold">Internet Speed Test</h2>
              <p className="text-xs text-[var(--muted)]">
                Bounded transfer with server-confirmed upload accounting (incompressible random payloads)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="chip-surface inline-flex rounded-full p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setSpeedMode("quick")}
                className={`rounded-full px-3 py-1 ${
                  speedMode === "quick" ? "bg-[var(--accent)] font-medium text-slate-950" : ""
                }`}
              >
                Quick (12 MB)
              </button>
              <button
                type="button"
                onClick={() => setSpeedMode("fiber")}
                className={`rounded-full px-3 py-1 ${
                  speedMode === "fiber" ? "bg-[var(--accent)] font-medium text-slate-950" : ""
                }`}
              >
                Fiber (4-stream)
              </button>
            </div>
            <button
              type="button"
              disabled={running || state.speedTestCooldownSec > 0}
              onClick={() => void runSpeed()}
              className="rounded-full bg-[var(--accent)] px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:opacity-90 disabled:opacity-50"
            >
              {running
                ? "Testing…"
                : state.speedTestCooldownSec > 0
                  ? `Cooldown ${state.speedTestCooldownSec}s`
                  : `Run ${speedMode === "fiber" ? "Fiber" : "Quick"} Test`}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="chip-surface rounded-2xl p-3">
            <div className="text-[10px] uppercase text-[var(--muted)]">Download</div>
            <div className="mt-1 font-mono text-lg font-semibold text-[var(--accent)]">
              {latest ? `${latest.downloadMbps} Mbps` : "—"}
            </div>
          </div>
          <div className="chip-surface rounded-2xl p-3">
            <div className="text-[10px] uppercase text-[var(--muted)]">Upload (Confirmed)</div>
            <div className="mt-1 font-mono text-lg font-semibold text-[var(--accent-2)]">
              {latest ? `${latest.uploadMbps} Mbps` : "—"}
            </div>
          </div>
          <div className="chip-surface rounded-2xl p-3">
            <div className="text-[10px] uppercase text-[var(--muted)]">Latency</div>
            <div className="mt-1 font-mono text-lg font-semibold">
              {latest ? `${latest.latencyMs} ms` : "—"}
            </div>
          </div>
          <div className="chip-surface rounded-2xl p-3">
            <div className="text-[10px] uppercase text-[var(--muted)]">Endpoint</div>
            <div className="mt-1 truncate text-xs font-medium">
              {latest ? latest.endpoint : "Not run"}
            </div>
          </div>
        </div>

        {speedMsg ? (
          <p className="mt-3 rounded-xl bg-black/25 px-3 py-2 font-mono text-xs text-[var(--accent)]">
            {speedMsg}
          </p>
        ) : null}

        <div className="mt-3">
          <SpeedChart history={state.speedTests} />
        </div>
      </section>

      {/* Uptime & Outage Timeline */}
      <section className="glass-panel rounded-3xl p-4">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[var(--accent)]" />
          <h3 className="font-display text-sm font-semibold">Observed Uptime Timeline (24h)</h3>
        </div>
        <div className="mt-3 space-y-2.5">
          {state.uptime.map((row) => (
            <div key={row.deviceId} className="chip-surface rounded-2xl p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">{row.deviceName}</span>
                <span className="font-mono text-[var(--accent)]">{row.uptimePct}%</span>
              </div>
              <div className="mt-2 flex gap-1">
                {row.buckets.map((b) => {
                  const pct = b.total > 0 ? b.online / b.total : 0;
                  const bg = b.gap
                    ? "bg-slate-600/40"
                    : pct >= 0.99
                      ? "bg-emerald-400/80"
                      : pct >= 0.5
                        ? "bg-amber-400/80"
                        : "bg-rose-500/80";
                  return (
                    <div
                      key={b.hour}
                      title={`${b.hour}: ${b.gap ? "No samples (collector gap)" : `${b.online}/${b.total} online`}`}
                      className={`h-4 flex-1 rounded-sm ${bg}`}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Web Push Notifications */}
      <section className="glass-panel rounded-3xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--accent)]" />
            <div>
              <h3 className="font-display text-sm font-semibold">Zero-Payload Web Push</h3>
              <p className="text-xs text-[var(--muted)]">
                VAPID P-256 keypair generated locally. Outbound endpoints validated with fail-closed SSRF & browser push allowlist.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void enableWebPush()}
            className="chip-surface inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium hover:border-[var(--accent)]"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
            Subscribe ({state.push.subscriptionCount})
          </button>
        </div>
        {pushMsg ? (
          <p className="mt-2 rounded-xl bg-black/25 px-3 py-2 text-xs text-[var(--text-soft)]">
            {pushMsg}
          </p>
        ) : null}
      </section>
    </div>
  );
}
