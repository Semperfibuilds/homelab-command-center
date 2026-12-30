// SPDX-License-Identifier: MIT
"use client";

import { Activity, BellOff, Radio, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatBytes, formatUptime } from "@/lib/time";
import type { HomelabDevice } from "@/lib/types";

export function DeviceDrawer({
  device,
  onClose,
}: {
  device: HomelabDevice | null;
  onClose: () => void;
}) {
  if (!device) return null;
  return <DeviceDrawerContent key={device.id} device={device} onClose={onClose} />;
}

function DeviceDrawerContent({
  device,
  onClose,
}: {
  device: HomelabDevice;
  onClose: () => void;
}) {
  const [pinging, setPinging] = useState(false);
  const [pingResult, setPingResult] = useState<string | null>(null);
  const [muteMsg, setMuteMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  async function handlePing() {
    setPinging(true);
    setPingResult(null);
    try {
      const res = await fetch("/api/network/ping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: device.id }),
      });
      const data = (await res.json()) as {
        reachable?: boolean;
        latencyMs?: number | null;
        simulated?: boolean;
        error?: string;
      };
      if (!mountedRef.current) return;
      if (!res.ok) {
        setPingResult(data.error || "Ping failed");
      } else if (data.reachable) {
        setPingResult(
          `Reachable (${data.latencyMs ?? "—"} ms)${data.simulated ? " · demo" : ""}`,
        );
      } else {
        setPingResult("No ICMP reply");
      }
    } catch {
      if (!mountedRef.current) return;
      setPingResult("Ping request failed");
    } finally {
      if (mountedRef.current) {
        setPinging(false);
      }
    }
  }

  async function handleMute() {
    setMuteMsg(null);
    try {
      const res = await fetch("/api/network/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mute", deviceId: device.id, minutes: 60 }),
      });
      if (!mountedRef.current) return;
      if (res.ok) {
        setMuteMsg("Alerts muted for 60 minutes");
      } else {
        setMuteMsg(`Failed to mute alerts (HTTP ${res.status})`);
      }
    } catch {
      if (!mountedRef.current) return;
      setMuteMsg("Could not mute device");
    }
  }

  return (
    <aside
      data-testid="device-drawer"
      className="glass-strong absolute inset-y-3 right-3 z-30 flex w-[calc(100%-1.5rem)] max-w-sm flex-col overflow-hidden rounded-2xl shadow-2xl"
    >
      <div className="flex items-start justify-between border-b border-white/10 p-4">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                device.online ? "bg-emerald-400" : "bg-slate-500"
              }`}
            />
            <h3 className="font-display text-base font-semibold">{device.name}</h3>
          </div>
          <p className="mt-0.5 text-xs text-[var(--muted)]">{device.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close device details"
          className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-white/10 hover:text-[var(--text)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        <div className="grid grid-cols-2 gap-2">
          <div className="chip-surface rounded-xl p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Address</div>
            <div className="mt-1 font-mono text-xs">{device.ip || "—"}</div>
          </div>
          <div className="chip-surface rounded-xl p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Connection</div>
            <div className="mt-1 font-medium capitalize">
              {device.connection}
              {device.relayRegion ? ` (${device.relayRegion})` : ""}
            </div>
          </div>
          <div className="chip-surface rounded-xl p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Latency</div>
            <div className="mt-1 font-mono">
              {device.latencyMs !== null ? `${device.latencyMs.toFixed(1)} ms` : "—"}
            </div>
          </div>
          <div className="chip-surface rounded-xl p-2.5">
            <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">OS / Kind</div>
            <div className="mt-1 capitalize">
              {device.os} · {device.kind}
            </div>
          </div>
        </div>

        {device.dnsName ? (
          <div className="chip-surface rounded-xl p-3">
            <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">MagicDNS</div>
            <div className="mt-1 break-all font-mono text-[11px]">{device.dnsName}</div>
          </div>
        ) : null}

        {(device.cpuPct !== undefined && device.cpuPct !== null) ||
        (device.ramPct !== undefined && device.ramPct !== null) ? (
          <div className="chip-surface space-y-2 rounded-xl p-3">
            <div className="flex items-center gap-1.5 font-medium">
              <Activity className="h-3.5 w-3.5 text-[var(--accent)]" />
              Host Telemetry
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-[10px] text-[var(--muted)]">CPU</div>
                <div className="font-mono text-sm font-semibold">{device.cpuPct ?? "—"}%</div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--muted)]">RAM</div>
                <div className="font-mono text-sm font-semibold">{device.ramPct ?? "—"}%</div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--muted)]">Disk</div>
                <div className="font-mono text-sm font-semibold">{device.diskPct ?? "—"}%</div>
              </div>
            </div>
            {device.uptimeSec ? (
              <div className="text-[11px] text-[var(--muted)]">
                Uptime: <span className="font-mono text-[var(--text)]">{formatUptime(device.uptimeSec)}</span>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="chip-surface flex items-center justify-between rounded-xl p-3">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Traffic RX / TX</div>
            <div className="mt-0.5 font-mono text-xs">
              {formatBytes(device.rxBytes)} / {formatBytes(device.txBytes)}
            </div>
          </div>
          {typeof device.keyExpiryDays === "number" ? (
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Key Expiry</div>
              <div
                className={`mt-0.5 font-mono text-xs ${
                  device.keyExpiryDays <= 14 ? "text-amber-400" : ""
                }`}
              >
                {device.keyExpiryDays}d
              </div>
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <div className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Device Controls</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pinging}
              onClick={() => void handlePing()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/50 bg-[var(--accent)]/15 px-3 py-1.5 text-xs font-medium hover:bg-[var(--accent)]/25 disabled:opacity-50"
            >
              <Radio className="h-3.5 w-3.5" />
              {pinging ? "Pinging…" : "Ping device"}
            </button>
            <button
              type="button"
              onClick={() => void handleMute()}
              className="chip-surface inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium hover:border-[var(--accent)]"
            >
              <BellOff className="h-3.5 w-3.5" />
              Mute alerts (1h)
            </button>
          </div>
          {pingResult ? (
            <p className="rounded-lg bg-black/25 px-2.5 py-1.5 font-mono text-[11px] text-[var(--accent)]">
              {pingResult}
            </p>
          ) : null}
          {muteMsg ? (
            <p className="rounded-lg bg-black/25 px-2.5 py-1.5 text-[11px] text-[var(--text-soft)]">
              {muteMsg}
            </p>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
