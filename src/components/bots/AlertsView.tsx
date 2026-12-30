// SPDX-License-Identifier: MIT
"use client";

import { BellRing, Bot as BotIcon, Check, Server } from "lucide-react";
import { useState } from "react";
import { buildUnifiedAlerts } from "@/lib/alerts";
import { formatRelativeTime } from "@/lib/time";
import { useCommandCenter } from "@/store/command-center";

export function AlertsView({ onRefreshNetwork }: { onRefreshNetwork: () => void }) {
  const [ackError, setAckError] = useState<string | null>(null);
  const networkState = useCommandCenter((s) => s.networkState);
  const botsState = useCommandCenter((s) => s.botsState);
  const selectBot = useCommandCenter((s) => s.selectBot);
  const setBotsView = useCommandCenter((s) => s.setBotsView);
  const selectDevice = useCommandCenter((s) => s.selectDevice);
  const setNetworkView = useCommandCenter((s) => s.setNetworkView);

  const netAlerts = networkState?.alerts ?? [];
  const unifiedBotAlerts = buildUnifiedAlerts({ networkState: null, botsState });

  async function ackNetworkAlert(alertId: string) {
    setAckError(null);
    try {
      const res = await fetch("/api/network/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ack", alertId }),
      });
      if (!res.ok) {
        setAckError(`Failed to acknowledge alert (HTTP ${res.status}).`);
        return;
      }
      onRefreshNetwork();
    } catch {
      setAckError("Could not reach server to acknowledge alert.");
    }
  }

  return (
    <div className="scrollbar-thin flex h-full flex-col gap-4 overflow-y-auto p-1">
      <div className="glass-panel flex items-center justify-between rounded-3xl p-4">
        <div className="flex items-center gap-2">
          <BellRing className="h-4 w-4 text-amber-400" />
          <div>
            <h2 className="font-display text-base font-semibold">
              Unified Alerts ({netAlerts.filter((a) => !a.acknowledged).length + unifiedBotAlerts.length})
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Combined homelab network alerts and autonomous bot fleet escalations
            </p>
          </div>
        </div>
      </div>

      <section className="glass-panel rounded-3xl p-4">
        <h3 className="flex items-center gap-2 font-display text-sm font-semibold">
          <Server className="h-4 w-4 text-[var(--accent)]" />
          Network Alerts ({netAlerts.length})
        </h3>
        {ackError ? (
          <p
            role="alert"
            className="mt-2 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200"
          >
            {ackError}
          </p>
        ) : null}
        {netAlerts.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--muted)]">No network alerts.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {netAlerts.map((a) => (
              <div
                key={a.id}
                className={`chip-surface flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3 text-xs ${
                  a.acknowledged ? "opacity-55" : ""
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-200">
                      {a.severity}
                    </span>
                    <span className="font-semibold">{a.title}</span>
                  </div>
                  <p className="mt-1 text-[var(--text-soft)]">{a.summary}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[var(--muted)]">
                    {formatRelativeTime(a.ts)}
                  </span>
                  {a.deviceId ? (
                    <button
                      type="button"
                      onClick={() => {
                        selectDevice(a.deviceId!);
                        setNetworkView("topology");
                      }}
                      className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] hover:bg-white/20"
                    >
                      Inspect Node
                    </button>
                  ) : null}
                  {!a.acknowledged ? (
                    <button
                      type="button"
                      onClick={() => void ackNetworkAlert(a.id)}
                      className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] hover:bg-white/20"
                    >
                      <Check className="h-3 w-3" /> Ack
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="glass-panel rounded-3xl p-4">
        <h3 className="flex items-center gap-2 font-display text-sm font-semibold">
          <BotIcon className="h-4 w-4 text-[var(--accent)]" />
          Bot Fleet Alerts ({unifiedBotAlerts.length})
        </h3>
        {unifiedBotAlerts.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--muted)]">No bot alerts.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {unifiedBotAlerts.map((a) => (
              <div
                key={a.id}
                className="chip-surface flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-200">
                      {a.severity}
                    </span>
                    <span className="font-semibold">{a.title}</span>
                  </div>
                  <p className="mt-1 text-[var(--text-soft)]">{a.summary}</p>
                </div>
                {a.targetId ? (
                  <button
                    type="button"
                    onClick={() => {
                      selectBot(a.targetId!, true);
                      setBotsView("office");
                    }}
                    className="rounded-full bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-slate-950"
                  >
                    Open Bot
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
