// SPDX-License-Identifier: MIT
"use client";

import { Cpu, HardDrive, MemoryStick, ShieldCheck } from "lucide-react";
import { useCallback } from "react";
import { formatUptime } from "@/lib/time";
import type { NetworkState, QualityLevel } from "@/lib/types";
import { useCommandCenter } from "@/store/command-center";
import { DeviceDrawer } from "./DeviceDrawer";
import { NeuralCoreCanvas } from "./NeuralCoreCanvas";
import { TopologyMap2D } from "./TopologyMap2D";

export function NetworkTopologyView({ state }: { state: NetworkState }) {
  const mode = useCommandCenter((s) => s.networkSceneMode);
  const setMode = useCommandCenter((s) => s.setNetworkSceneMode);
  const quality = useCommandCenter((s) => s.quality);
  const setQuality = useCommandCenter((s) => s.setQuality);
  const theme = useCommandCenter((s) => s.theme);
  const selectedDeviceId = useCommandCenter((s) => s.selectedDeviceId);
  const selectDevice = useCommandCenter((s) => s.selectDevice);

  const selectedDevice = state.devices.find((d) => d.id === selectedDeviceId) ?? null;
  const onlineCount = state.devices.filter((d) => d.online).length;

  const handleFallback = useCallback(() => {
    setMode("2d");
  }, [setMode]);

  return (
    <div className="relative flex h-full min-h-0 flex-col gap-2.5 sm:gap-3 lg:flex-row">
      <div className="canvas-stage relative min-h-[380px] flex-1 overflow-hidden rounded-3xl">
        {/* Top floating controls */}
        <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-20 flex items-center justify-between gap-1.5 sm:inset-x-3 sm:top-3 sm:gap-2">
          <div className="pointer-events-auto flex min-w-0 items-center gap-1.5">
            <div className="glass-panel inline-flex shrink-0 rounded-full p-0.5 text-[11px] sm:p-1 sm:text-xs">
              <button
                type="button"
                data-testid="network-mode-3d"
                onClick={() => setMode("3d")}
                className={`whitespace-nowrap rounded-full px-2.5 py-1 font-medium transition sm:px-3 ${
                  mode === "3d"
                    ? "bg-[var(--accent)] text-slate-950"
                    : "text-[var(--text-soft)] hover:text-[var(--text)]"
                }`}
              >
                <span className="sm:hidden">3D Core</span>
                <span className="hidden sm:inline">3D Neural Core</span>
              </button>
              <button
                type="button"
                data-testid="network-mode-2d"
                onClick={() => setMode("2d")}
                className={`whitespace-nowrap rounded-full px-2.5 py-1 font-medium transition sm:px-3 ${
                  mode === "2d"
                    ? "bg-[var(--accent)] text-slate-950"
                    : "text-[var(--text-soft)] hover:text-[var(--text)]"
                }`}
              >
                <span className="sm:hidden">2D Map</span>
                <span className="hidden sm:inline">2D Topology</span>
              </button>
            </div>
            <select
              aria-label="3D Render Quality"
              value={quality}
              onChange={(e) => setQuality(e.target.value as QualityLevel)}
              className="glass-panel shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium outline-none sm:px-3 sm:py-1.5 sm:text-xs"
            >
              <option value="high">High</option>
              <option value="balanced">Balanced</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div className="glass-panel pointer-events-auto hidden shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-xs lg:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span className="font-mono">{state.tailscale.tailnet || "local"}</span>
            <span className="text-[var(--muted)]">·</span>
            <span>
              {onlineCount}/{state.devices.length} online
            </span>
            {state.tailscale.funnelActive ? (
              <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] text-rose-300">
                Funnel ON
              </span>
            ) : (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                Tailnet Private
              </span>
            )}
          </div>
        </div>

        {/* Main 3D / 2D Stage */}
        {mode === "3d" ? (
          <NeuralCoreCanvas
            devices={state.devices}
            theme={theme}
            quality={quality}
            selectedDeviceId={selectedDeviceId}
            onSelectDevice={selectDevice}
            onWebglFallback={handleFallback}
          />
        ) : (
          <div className="h-full pt-14">
            <TopologyMap2D
              devices={state.devices}
              topology={state.topology}
              selectedDeviceId={selectedDeviceId}
              onSelectDevice={selectDevice}
            />
          </div>
        )}

        <DeviceDrawer device={selectedDevice} onClose={() => selectDevice(null)} />
      </div>

      {/* Right Rail Summary Panel (Host Vitals + Device List) */}
      <aside className="glass-panel flex max-h-[188px] w-full shrink-0 flex-col overflow-hidden rounded-3xl sm:max-h-[240px] lg:max-h-none lg:w-80">
        <div className="border-b border-white/10 p-2.5 sm:p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)] sm:text-[11px]">
              Host Vitals
            </span>
            <span className="font-mono text-[10px] text-[var(--accent)] sm:text-[11px]">
              {formatUptime(state.host.uptimeSec)}
            </span>
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5 sm:mt-2 sm:gap-2">
            <div className="chip-surface flex items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 sm:block sm:p-2 sm:text-center">
              <Cpu className="h-3 w-3 shrink-0 text-[var(--accent)] sm:mx-auto sm:h-3.5 sm:w-3.5" />
              <div className="font-mono text-xs font-semibold sm:mt-1 sm:text-sm">
                {state.host.cpuPct}%
              </div>
              <div className="hidden text-[10px] text-[var(--muted)] sm:block">CPU</div>
            </div>
            <div className="chip-surface flex items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 sm:block sm:p-2 sm:text-center">
              <MemoryStick className="h-3 w-3 shrink-0 text-[var(--accent-2)] sm:mx-auto sm:h-3.5 sm:w-3.5" />
              <div className="font-mono text-xs font-semibold sm:mt-1 sm:text-sm">
                {state.host.ramPct}%
              </div>
              <div className="hidden text-[10px] text-[var(--muted)] sm:block">RAM</div>
            </div>
            <div className="chip-surface flex items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 sm:block sm:p-2 sm:text-center">
              <HardDrive className="h-3 w-3 shrink-0 text-amber-400 sm:mx-auto sm:h-3.5 sm:w-3.5" />
              <div className="font-mono text-xs font-semibold sm:mt-1 sm:text-sm">
                {state.host.diskPct}%
              </div>
              <div className="hidden text-[10px] text-[var(--muted)] sm:block">Disk</div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-3 pt-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)] sm:px-3.5 sm:pt-3 sm:text-[11px]">
          <span>Tailnet Nodes</span>
          <span>
            {onlineCount}/{state.devices.length}
          </span>
        </div>

        <div className="scrollbar-thin mt-1.5 flex-1 space-y-1 overflow-y-auto px-2.5 pb-2.5 sm:mt-2 sm:space-y-1.5 sm:px-3 sm:pb-3">
          {state.devices.map((dev) => {
            const active = dev.id === selectedDeviceId;
            return (
              <button
                key={dev.id}
                type="button"
                onClick={() => selectDevice(dev.id)}
                className={`flex w-full items-center justify-between rounded-2xl border px-3 py-2 text-left transition ${
                  active
                    ? "border-[var(--accent)] bg-[var(--accent)]/12"
                    : "border-transparent bg-white/[0.03] hover:border-white/15"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        !dev.online
                          ? "bg-slate-500"
                          : dev.connection === "relay"
                            ? "bg-amber-400"
                            : "bg-emerald-400"
                      }`}
                    />
                    <span className="truncate text-xs font-medium">{dev.name}</span>
                  </div>
                  <div className="mt-0.5 truncate pl-4 font-mono text-[10px] text-[var(--muted)]">
                    {dev.ip} · {dev.connection}
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-[var(--text-soft)]">
                  {dev.latencyMs !== null ? `${dev.latencyMs}ms` : "off"}
                </span>
              </button>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
