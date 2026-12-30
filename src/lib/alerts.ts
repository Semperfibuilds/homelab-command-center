// SPDX-License-Identifier: MIT
import type { CommandCenterState, NetworkState } from "./types";

export interface UnifiedAlertItem {
  id: string;
  domain: "network" | "bots";
  severity: "critical" | "warning" | "info";
  title: string;
  summary: string;
  targetId?: string;
  targetLabel?: string;
  ts?: string;
}

export function buildUnifiedAlerts(input: {
  networkState: NetworkState | null;
  botsState: CommandCenterState | null;
  botsError?: string | null;
  networkError?: string | null;
}): UnifiedAlertItem[] {
  const out: UnifiedAlertItem[] = [];

  if (input.networkError) {
    out.push({
      id: "feed-net-err",
      domain: "network",
      severity: "critical",
      title: "Network telemetry feed error",
      summary: input.networkError,
    });
  }
  if (input.botsError) {
    out.push({
      id: "feed-bots-err",
      domain: "bots",
      severity: "critical",
      title: "Bot fleet feed error",
      summary: input.botsError,
    });
  }

  for (const alert of input.networkState?.alerts ?? []) {
    if (alert.acknowledged) continue;
    out.push({
      id: `net-${alert.id}`,
      domain: "network",
      severity: alert.severity,
      title: alert.title,
      summary: alert.summary,
      targetId: alert.deviceId,
      targetLabel: alert.deviceName,
      ts: alert.ts,
    });
  }

  for (const need of input.botsState?.needsYou ?? []) {
    out.push({
      id: `need-${need.id}`,
      domain: "bots",
      severity: need.priority === "high" ? "critical" : "warning",
      title: need.title,
      summary: `${need.botName}: ${need.summary || "Waiting for human input."}`,
      targetId: need.botId,
      targetLabel: need.botName,
    });
  }

  for (const bot of input.botsState?.bots ?? []) {
    for (const a of bot.alertsForHuman) {
      out.push({
        id: `botalert-${bot.id}-${a.id}`,
        domain: "bots",
        severity:
          a.severity === "critical"
            ? "critical"
            : a.severity === "info"
              ? "info"
              : "warning",
        title: a.title,
        summary: `${bot.name}: ${a.summary}`,
        targetId: bot.id,
        targetLabel: bot.name,
      });
    }
  }

  for (const mail of input.botsState?.mailbox ?? []) {
    if (mail.staleOpen) {
      out.push({
        id: `stale-${mail.id}`,
        domain: "bots",
        severity: "info",
        title: `Stale handoff: ${mail.subject}`,
        summary: `${mail.fromBot} -> ${mail.toBot} (${mail.timestampLocal || "open > 48h"})`,
      });
    }
  }

  return out;
}
