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
    <div className="relative flex h-full min-h-0 flex-col gap-3 lg:flex-row">
      <div className="canvas-stage relative min-h-[380px] flex-1 overflow-hidden rounded-3xl">
        {/* Top floating controls */}
        <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <div className="glass-panel inline-flex rounded-full p-1 text-xs">
              <button
                type="button"
                data-testid="network-mode-3d"
                onClick={() => setMode("3d")}
                className={`rounded-full px-3 py-1 font-medium transition ${
                  mode === "3d"
                    ? "bg-[var(--accent)] text-slate-950"
                    : "text-[var(--text-soft)] hover:text-[var(--text)]"
                }`}
              >
                3D Neural Core
              </button>
              <button
                type="button"
                data-testid="network-mode-2d"
                onClick={() => setMode("2d")}
                className={`rounded-full px-3 py-1 font-medium transition ${
                  mode === "2d"
                    ? "bg-[var(--accent)] text-slate-950"
                    : "text-[var(--text-soft)] hover:text-[var(--text)]"
                }`}
              >
                2D Topology
              </button>
            </div>
            <select
              aria-label="3D Render Quality"
              value={quality}
              onChange={(e) => setQuality(e.target.value as QualityLevel)}
              className="glass-panel rounded-full px-3 py-1.5 text-xs font-medium outline-none"
            >
              <option value="high">High</option>
              <option value="balanced">Balanced</option>
              <option value="low">Low (Pi / Mobile)</option>
            </select>
          </div>

          <div className="glass-panel pointer-events-auto hidden items-center gap-2 rounded-full px-3 py-1.5 text-xs sm:inline-flex">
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
      <aside className="glass-panel flex max-h-[340px] w-full flex-col overflow-hidden rounded-3xl lg:max-h-none lg:w-80">
        <div className="border-b border-white/10 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Host Vitals
            </span>
            <span className="font-mono text-[11px] text-[var(--accent)]">
              {formatUptime(state.host.uptimeSec)}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <div className="chip-surface rounded-xl p-2 text-center">
              <Cpu className="mx-auto h-3.5 w-3.5 text-[var(--accent)]" />
              <div className="mt-1 font-mono text-sm font-semibold">{state.host.cpuPct}%</div>
              <div className="text-[10px] text-[var(--muted)]">CPU</div>
            </div>
            <div className="chip-surface rounded-xl p-2 text-center">
              <MemoryStick className="mx-auto h-3.5 w-3.5 text-[var(--accent-2)]" />
              <div className="mt-1 font-mono text-sm font-semibold">{state.host.ramPct}%</div>
              <div className="text-[10px] text-[var(--muted)]">RAM</div>
            </div>
            <div className="chip-surface rounded-xl p-2 text-center">
              <HardDrive className="mx-auto h-3.5 w-3.5 text-amber-400" />
              <div className="mt-1 font-mono text-sm font-semibold">{state.host.diskPct}%</div>
              <div className="text-[10px] text-[var(--muted)]">Disk</div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-3.5 pt-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
          <span>Tailnet Nodes</span>
          <span>
            {onlineCount}/{state.devices.length}
          </span>
        </div>

        <div className="scrollbar-thin mt-2 flex-1 space-y-1.5 overflow-y-auto px-3 pb-3">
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
