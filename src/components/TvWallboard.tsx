// SPDX-License-Identifier: MIT
"use client";

import { X } from "lucide-react";
import { buildUnifiedAlerts } from "@/lib/alerts";
import { useCommandCenter } from "@/store/command-center";

export function TvWallboard() {
  const tvMode = useCommandCenter((s) => s.tvMode);
  const setTvMode = useCommandCenter((s) => s.setTvMode);
  const networkState = useCommandCenter((s) => s.networkState);
  const botsState = useCommandCenter((s) => s.botsState);

  if (!tvMode) return null;

  const onlineDevices = networkState?.devices.filter((d) => d.online).length ?? 0;
  const totalDevices = networkState?.devices.length ?? 0;
  const latestSpeed =
    networkState?.speedTests[networkState.speedTests.length - 1] ?? null;
  const alertCount = buildUnifiedAlerts({ networkState, botsState }).length;

  return (
    <div className="fixed inset-0 z-50 flex flex-col gap-6 overflow-auto bg-[#040915] p-8 text-slate-100">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">
            Homelab Command Center · Wallboard
          </h1>
          <p className="text-sm text-slate-400">
            {networkState?.tailscale.tailnet || "Private Tailnet"} · Live Network & Autonomous Bot Fleet
          </p>
        </div>
        <button
          type="button"
          onClick={() => setTvMode(false)}
          className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm hover:bg-white/20"
        >
          <X className="h-4 w-4" /> Exit TV Mode
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="glass-panel rounded-3xl p-6">
          <div className="text-xs uppercase tracking-widest text-slate-400">Nodes Online</div>
          <div className="mt-2 font-mono text-4xl font-bold text-[var(--accent)]">
            {onlineDevices}/{totalDevices}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            CPU {networkState?.host.cpuPct ?? 0}% · RAM {networkState?.host.ramPct ?? 0}%
          </div>
        </div>
        <div className="glass-panel rounded-3xl p-6">
          <div className="text-xs uppercase tracking-widest text-slate-400">Internet Speed</div>
          <div className="mt-2 font-mono text-4xl font-bold text-emerald-400">
            {latestSpeed ? `${latestSpeed.downloadMbps}↓` : "—"}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {latestSpeed ? `${latestSpeed.uploadMbps}↑ Mbps · ${latestSpeed.latencyMs} ms` : "No tests yet"}
          </div>
        </div>
        <div className="glass-panel rounded-3xl p-6">
          <div className="text-xs uppercase tracking-widest text-slate-400">Bots Working</div>
          <div className="mt-2 font-mono text-4xl font-bold text-sky-400">
            {botsState?.fleetSummary.workingBots ?? 0}/{botsState?.fleetSummary.totalBots ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Collaborating: {botsState?.fleetSummary.communicatingBots ?? 0}
          </div>
        </div>
        <div className="glass-panel rounded-3xl p-6">
          <div className="text-xs uppercase tracking-widest text-slate-400">Needs You</div>
          <div className="mt-2 font-mono text-4xl font-bold text-amber-400">
            {botsState?.needsYou.length ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Unified Alerts: {alertCount}
          </div>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="glass-panel rounded-3xl p-6">
          <h2 className="font-display text-lg font-semibold">Devices</h2>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {(networkState?.devices ?? []).map((d) => (
              <div key={d.id} className="chip-surface flex items-center justify-between rounded-2xl px-4 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      d.online ? "bg-emerald-400" : "bg-slate-500"
                    }`}
                  />
                  <span className="truncate text-sm font-medium">{d.name}</span>
                </div>
                <span className="font-mono text-xs text-slate-400">
                  {d.latencyMs != null ? `${d.latencyMs}ms` : d.online ? "up" : "down"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-6">
          <h2 className="font-display text-lg font-semibold">Needs Your Input</h2>
          <div className="mt-4 space-y-3">
            {(botsState?.needsYou ?? []).slice(0, 6).map((item) => (
              <div key={item.id} className="chip-surface rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-amber-300">
                  <span className="font-semibold">{item.botName}</span>
                  <span className="uppercase">{item.priority}</span>
                </div>
                <div className="mt-1 text-sm font-medium">{item.title}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
