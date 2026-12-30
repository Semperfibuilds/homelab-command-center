// SPDX-License-Identifier: MIT
"use client";

import { Cpu, Radio, Search, Server } from "lucide-react";
import { useMemo, useState } from "react";
import { formatBytes, formatUptime } from "@/lib/time";
import type { NetworkState } from "@/lib/types";
import { useCommandCenter } from "@/store/command-center";

function Sparkline({
  points,
  stroke,
  label,
}: {
  points: number[];
  stroke: string;
  label: string;
}) {
  if (points.length < 2) return null;
  const w = 260;
  const h = 54;
  const max = Math.max(100, ...points);
  const path = points
    .map((val, idx) => {
      const x = (idx / (points.length - 1)) * w;
      const y = h - (val / max) * (h - 8) - 4;
      return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="chip-surface rounded-2xl p-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[var(--muted)]">{label}</span>
        <span className="font-mono font-semibold">{points[points.length - 1]}%</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-2 h-12 w-full" role="img" aria-label={label}>
        <path d={path} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function DevicesView({ state }: { state: NetworkState }) {
  const [query, setQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [pingStates, setPingStates] = useState<Record<string, string>>({});
  const selectDevice = useCommandCenter((s) => s.selectDevice);
  const setNetworkView = useCommandCenter((s) => s.setNetworkView);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.devices.filter((d) => {
      if (groupFilter !== "all" && d.group !== groupFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.hostname.toLowerCase().includes(q) ||
        d.ip.includes(q) ||
        d.os.toLowerCase().includes(q) ||
        d.subtitle.toLowerCase().includes(q)
      );
    });
  }, [state.devices, query, groupFilter]);

  async function runPing(deviceId: string) {
    setPingStates((prev) => ({ ...prev, [deviceId]: "Pinging…" }));
    try {
      const res = await fetch("/api/network/ping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
      const data = (await res.json()) as {
        reachable?: boolean;
        latencyMs?: number | null;
        error?: string;
      };
      if (!res.ok) {
        setPingStates((prev) => ({ ...prev, [deviceId]: data.error || "Error" }));
      } else {
        setPingStates((prev) => ({
          ...prev,
          [deviceId]: data.reachable ? `${data.latencyMs ?? "—"} ms` : "Unreachable",
        }));
      }
    } catch {
      setPingStates((prev) => ({ ...prev, [deviceId]: "Failed" }));
    }
  }

  return (
    <div className="scrollbar-thin flex h-full flex-col gap-4 overflow-y-auto p-1">
      {/* Host Telemetry Sparklines */}
      <section className="glass-panel rounded-3xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold">{state.host.name}</h2>
            <p className="text-xs text-[var(--muted)]">
              {state.host.os} ({state.host.arch}) · RAM {state.host.ramUsedGb} / {state.host.ramTotalGb} GB · Uptime{" "}
              {formatUptime(state.host.uptimeSec)}
            </p>
          </div>
          <span className="chip-surface rounded-full px-3 py-1 font-mono text-xs text-[var(--accent)]">
            {state.tailscale.method.toUpperCase()} · {state.tailscale.tailnet || "local"}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          <Sparkline
            points={state.history.map((p) => p.cpuPct)}
            stroke="var(--accent)"
            label="CPU (90m rolling)"
          />
          <Sparkline
            points={state.history.map((p) => p.ramPct)}
            stroke="var(--accent-2)"
            label="Memory (90m rolling)"
          />
        </div>
      </section>

      {/* Search & Group Filter */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="glass-panel flex flex-1 items-center gap-2 rounded-2xl px-3 py-2">
          <Search className="h-4 w-4 text-[var(--muted)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter devices by name, IP, OS, or role…"
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>
        <div className="glass-panel inline-flex rounded-2xl p-1 text-xs">
          {["all", "servers", "computers", "mobile", "network"].map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroupFilter(g)}
              className={`rounded-xl px-3 py-1.5 capitalize transition ${
                groupFilter === g
                  ? "bg-[var(--accent)] font-medium text-slate-950"
                  : "text-[var(--text-soft)] hover:text-[var(--text)]"
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Device Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((dev) => (
          <div key={dev.id} className="glass-panel flex flex-col justify-between rounded-3xl p-4">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                        !dev.online
                          ? "bg-slate-500"
                          : dev.connection === "relay"
                            ? "bg-amber-400"
                            : "bg-emerald-400"
                      }`}
                    />
                    <h3 className="truncate font-display text-sm font-semibold">{dev.name}</h3>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-[var(--muted)]">{dev.subtitle}</p>
                </div>
                <span className="chip-surface shrink-0 rounded-full px-2.5 py-0.5 text-[11px] capitalize">
                  {dev.connection}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                <div className="chip-surface rounded-xl px-2.5 py-1.5">
                  <span className="text-[var(--muted)]">IP: </span>
                  <span className="font-mono">{dev.ip || "—"}</span>
                </div>
                <div className="chip-surface rounded-xl px-2.5 py-1.5">
                  <span className="text-[var(--muted)]">Latency: </span>
                  <span className="font-mono">
                    {dev.latencyMs !== null ? `${dev.latencyMs} ms` : "—"}
                  </span>
                </div>
                <div className="chip-surface rounded-xl px-2.5 py-1.5">
                  <span className="text-[var(--muted)]">Traffic: </span>
                  <span className="font-mono">
                    {formatBytes(dev.rxBytes)} / {formatBytes(dev.txBytes)}
                  </span>
                </div>
                <div className="chip-surface rounded-xl px-2.5 py-1.5">
                  <span className="text-[var(--muted)]">OS: </span>
                  <span className="capitalize">{dev.os}</span>
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void runPing(dev.id)}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3 py-1 text-xs font-medium hover:bg-[var(--accent)]/20"
                >
                  <Radio className="h-3 w-3" />
                  Ping
                </button>
                <button
                  type="button"
                  onClick={() => {
                    selectDevice(dev.id);
                    setNetworkView("topology");
                  }}
                  className="chip-surface rounded-full px-3 py-1 text-xs hover:border-[var(--accent)]"
                >
                  Inspect on Map
                </button>
              </div>
              {pingStates[dev.id] ? (
                <span className="font-mono text-[11px] text-[var(--accent)]">
                  {pingStates[dev.id]}
                </span>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {/* Optional Local Ollama Models Panel */}
      <section className="glass-panel rounded-3xl p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[var(--accent)]" />
            <h3 className="font-display text-sm font-semibold">Local AI Models (Ollama)</h3>
          </div>
          <span className="text-xs text-[var(--muted)]">
            {state.ollama.available ? state.ollama.hostLabel : "Offline / optional"}
          </span>
        </div>
        {state.ollama.available && state.ollama.models.length > 0 ? (
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {state.ollama.models.map((m) => (
              <div key={m.name} className="chip-surface rounded-2xl p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono font-medium">{m.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] ${
                      m.loaded
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-white/10 text-[var(--muted)]"
                    }`}
                  >
                    {m.loaded ? "Loaded" : "Ready"}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-[var(--muted)]">
                  {m.sizeGb} GB {m.quantization ? `· ${m.quantization}` : ""}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 flex items-center gap-2 text-xs text-[var(--muted)]">
            <Server className="h-3.5 w-3.5" />
            No local Ollama server detected. Run Ollama on port 11434 or set OLLAMA_URL in Setup.
          </p>
        )}
      </section>
    </div>
  );
}
