// SPDX-License-Identifier: MIT
import path from "node:path";
import { dispatchAlertNotifications } from "./alerts-dispatch";
import { getRuntimeConfig } from "./config-store";
import { buildDemoNetworkState } from "./demo-data";
import { getSpeedTestHistory } from "./speedtest";
import {
  atomicWriteJson,
  getDataDir,
  readJsonWithRecovery,
  withFileLock,
  withFileLockSync,
} from "./storage";
import {
  collectLocalHostStats,
  detectTailscaleNetwork,
  pingIpAddress,
  probeOllama,
} from "./tailscale";
import type {
  HomelabDevice,
  NetworkAlert,
  NetworkState,
  TelemetryPoint,
  TopologyLayout,
  TopologyPosition,
  UptimeBucket,
  UptimeDeviceTimeline,
} from "./types";
import { getWebPushStatus } from "./web-push";

interface StoredUptimeBucket {
  hourKey: string;
  online: number;
  total: number;
}

interface StoredNetworkAux {
  history: TelemetryPoint[];
  alerts: NetworkAlert[];
  mutedDevices: Record<string, string>;
  consecutiveFailures: Record<string, number>;
  uptimeHistory?: Record<string, StoredUptimeBucket[]>;
}

const UPTIME_WINDOW_HOURS = 24;

function defaultAux(): StoredNetworkAux {
  return {
    history: [],
    alerts: [],
    mutedDevices: {},
    consecutiveFailures: {},
    uptimeHistory: {},
  };
}

function getHourStartMs(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours());
}

function formatHourKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 13) + ":00Z";
}

function parseHourKeyMs(hourKey: string): number {
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:00Z$/.test(hourKey)
    ? hourKey.replace(":00Z", ":00:00.000Z")
    : hourKey;
  return Date.parse(normalized);
}

function updateUptimeHistory(
  existing: Record<string, StoredUptimeBucket[]> | undefined,
  devices: HomelabDevice[],
  nowMs: number,
): Record<string, StoredUptimeBucket[]> {
  const currentHourMs = getHourStartMs(nowMs);
  const currentHourKey = formatHourKey(currentHourMs);
  const cutoffMs = currentHourMs - (UPTIME_WINDOW_HOURS - 1) * 3600_000;
  const next: Record<string, StoredUptimeBucket[]> = {};

  if (existing && typeof existing === "object") {
    for (const [deviceId, buckets] of Object.entries(existing)) {
      if (!Array.isArray(buckets)) continue;
      const valid = buckets
        .filter((b) => {
          if (!b || typeof b.hourKey !== "string") return false;
          const ts = parseHourKeyMs(b.hourKey);
          return (
            Number.isFinite(ts) &&
            ts >= cutoffMs &&
            typeof b.online === "number" &&
            Number.isFinite(b.online) &&
            typeof b.total === "number" &&
            Number.isFinite(b.total) &&
            b.total > 0
          );
        })
        .sort((a, b) => parseHourKeyMs(a.hourKey) - parseHourKeyMs(b.hourKey))
        .slice(-UPTIME_WINDOW_HOURS);
      if (valid.length > 0) {
        next[deviceId] = valid.map((b) => ({
          hourKey: b.hourKey,
          online: b.online,
          total: b.total,
        }));
      }
    }
  }

  for (const dev of devices) {
    const series = next[dev.id] ? [...next[dev.id]!] : [];
    const existingIdx = series.findIndex((b) => b.hourKey === currentHourKey);
    if (existingIdx !== -1) {
      const bucket = series[existingIdx]!;
      bucket.total += 1;
      if (dev.online) bucket.online += 1;
    } else {
      series.push({
        hourKey: currentHourKey,
        online: dev.online ? 1 : 0,
        total: 1,
      });
    }
    next[dev.id] = series
      .sort((a, b) => parseHourKeyMs(a.hourKey) - parseHourKeyMs(b.hourKey))
      .slice(-UPTIME_WINDOW_HOURS);
  }

  return next;
}

function buildUptimeTimelines(
  devices: HomelabDevice[],
  uptimeHistory: Record<string, StoredUptimeBucket[]>,
  nowMs: number,
): UptimeDeviceTimeline[] {
  const currentHourMs = getHourStartMs(nowMs);
  return devices.slice(0, 8).map((dev) => {
    const stored = uptimeHistory[dev.id] ?? [];
    const byHour = new Map<string, StoredUptimeBucket>();
    for (const entry of stored) {
      byHour.set(entry.hourKey, entry);
    }

    const buckets: UptimeBucket[] = [];
    let onlineSum = 0;
    let totalSum = 0;
    for (let h = UPTIME_WINDOW_HOURS - 1; h >= 0; h -= 1) {
      const hour = formatHourKey(currentHourMs - h * 3600_000);
      const entry = byHour.get(hour);
      if (entry && entry.total > 0) {
        onlineSum += entry.online;
        totalSum += entry.total;
        buckets.push({
          hour,
          online: entry.online,
          total: entry.total,
          gap: false,
        });
      } else {
        buckets.push({
          hour,
          online: 0,
          total: 0,
          gap: true,
        });
      }
    }

    return {
      deviceId: dev.id,
      deviceName: dev.name,
      uptimePct: totalSum > 0 ? Math.round((onlineSum / totalSum) * 1000) / 10 : 100,
      buckets,
    };
  });
}

function topologyPath(): string {
  return path.join(getDataDir(), "topology-layout.json");
}

function auxPath(): string {
  return path.join(getDataDir(), "network-aux.json");
}

export function readTopologyLayout(fallbackPositions: Record<string, TopologyPosition> = {}): TopologyLayout {
  const stored = readJsonWithRecovery<TopologyLayout | null>(topologyPath(), null);
  if (stored && typeof stored.revision === "number" && stored.positions) {
    return stored;
  }
  return {
    revision: 1,
    updatedAt: new Date().toISOString(),
    positions: fallbackPositions,
  };
}

/**
 * Save 2D topology positions with canonical equality check + monotonic revision,
 * preventing the 2D autosave ping-pong loop present in the source app.
 */
export function saveTopologyLayout(
  incomingPositions: Record<string, TopologyPosition>,
  expectedRevision?: number,
):
  | { ok: true; layout: TopologyLayout; changed: boolean }
  | { ok: false; status: number; error: string; layout?: TopologyLayout } {
  return withFileLockSync(topologyPath(), () => {
    const current = readTopologyLayout();
    if (
      expectedRevision !== undefined &&
      Number.isFinite(expectedRevision) &&
      expectedRevision < current.revision
    ) {
      return {
        ok: false,
        status: 409,
        error: "Stale topology revision; reload latest layout before saving.",
        layout: current,
      };
    }

    const sanitized: Record<string, TopologyPosition> = {};
    for (const [id, pos] of Object.entries(incomingPositions)) {
      if (
        !id ||
        id.length > 80 ||
        typeof pos?.x !== "number" ||
        typeof pos?.y !== "number" ||
        !Number.isFinite(pos.x) ||
        !Number.isFinite(pos.y)
      ) {
        continue;
      }
      sanitized[id] = {
        x: Math.round(Math.max(40, Math.min(920, pos.x))),
        y: Math.round(Math.max(40, Math.min(540, pos.y))),
      };
    }

    const canonicalCurrent = JSON.stringify(
      Object.keys(current.positions)
        .sort()
        .map((k) => [k, current.positions[k]]),
    );
    const canonicalNext = JSON.stringify(
      Object.keys(sanitized)
        .sort()
        .map((k) => [k, sanitized[k]]),
    );

    if (canonicalCurrent === canonicalNext) {
      return { ok: true, layout: current, changed: false };
    }

    const next: TopologyLayout = {
      revision: current.revision + 1,
      updatedAt: new Date().toISOString(),
      positions: sanitized,
    };
    atomicWriteJson(topologyPath(), next, { backup: true });
    return { ok: true, layout: next, changed: true };
  });
}

export function acknowledgeNetworkAlert(alertId: string): boolean {
  return withFileLockSync(auxPath(), () => {
    const aux = readJsonWithRecovery<StoredNetworkAux>(auxPath(), defaultAux());
    let found = false;
    for (const a of aux.alerts) {
      if (a.id === alertId) {
        a.acknowledged = true;
        found = true;
      }
    }
    if (found) {
      atomicWriteJson(auxPath(), aux, { backup: true });
    }
    return found;
  });
}

export function muteDeviceAlerts(deviceId: string, minutes: number): string {
  return withFileLockSync(auxPath(), () => {
    const aux = readJsonWithRecovery<StoredNetworkAux>(auxPath(), defaultAux());
    const until = new Date(Date.now() + Math.max(5, Math.min(1440, minutes)) * 60_000).toISOString();
    aux.mutedDevices[deviceId] = until;
    atomicWriteJson(auxPath(), aux, { backup: true });
    return until;
  });
}

export async function getNetworkState(): Promise<NetworkState> {
  const config = getRuntimeConfig();
  const speed = getSpeedTestHistory();
  const push = getWebPushStatus();

  if (config.demoMode) {
    const demo = buildDemoNetworkState();
    const layout = readTopologyLayout(demo.topology.positions);
    return {
      ...demo,
      speedTests: speed.history.length > 0 ? speed.history : demo.speedTests,
      speedTestRunning: speed.running,
      speedTestCooldownSec: speed.cooldownSec,
      topology: layout,
      push,
    };
  }

  const tsResult = await detectTailscaleNetwork(config.deviceLabels, config.tailscaleTailnet);
  const peerOllamaCandidates = tsResult.devices
    .filter((d) => d.online && !d.isSelf && d.ip)
    .map((d) => ({ ip: d.ip, name: d.name }));
  const ollama = await probeOllama(config.ollamaUrl, peerOllamaCandidates);
  const host = collectLocalHostStats();

  const devices: HomelabDevice[] = [...tsResult.devices];
  const selfDevice = devices.find((d) => d.isSelf);
  if (selfDevice) {
    selfDevice.cpuPct = host.cpuPct;
    selfDevice.ramPct = host.ramPct;
    selfDevice.diskPct = host.diskPct;
    selfDevice.uptimeSec = host.uptimeSec;
  } else {
    devices.unshift({
      id: "local-host",
      name: host.name,
      hostname: host.name,
      subtitle: `${host.os} (${host.arch}) · Local Host`,
      ip: "127.0.0.1",
      os: host.os,
      kind: "server",
      group: "servers",
      online: true,
      isSelf: true,
      connection: "self",
      latencyMs: 0.2,
      rxBytes: 0,
      txBytes: 0,
      cpuPct: host.cpuPct,
      ramPct: host.ramPct,
      diskPct: host.diskPct,
      uptimeSec: host.uptimeSec,
      tags: ["self"],
      controls: ["ping"],
    });
  }

  // Ping configured optional LAN-only devices
  for (const lan of config.lanDevices) {
    const ping = await pingIpAddress(lan.ip).catch(() => ({ reachable: false, latencyMs: null }));
    devices.push({
      id: lan.id,
      name: lan.name,
      hostname: lan.ip,
      subtitle: lan.subtitle || `LAN device · ${lan.ip}`,
      ip: lan.ip,
      os: "network",
      kind: lan.kind,
      group: "network",
      online: ping.reachable,
      connection: ping.reachable ? "lan" : "offline",
      latencyMs: ping.latencyMs,
      rxBytes: 0,
      txBytes: 0,
      tags: ["lan"],
      controls: ["ping"],
    });
  }

  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const { history, alerts, uptimeHistory } = await withFileLock(auxPath(), () => {
    const aux = readJsonWithRecovery<StoredNetworkAux>(auxPath(), defaultAux());
    aux.history.push({
      ts: nowIso,
      cpuPct: host.cpuPct,
      ramPct: host.ramPct,
      diskPct: host.diskPct,
    });
    aux.history = aux.history.slice(-120);
    aux.uptimeHistory = updateUptimeHistory(aux.uptimeHistory, devices, nowMs);

    // Consecutive-failure alert gating (2 consecutive offline samples before alerting)
    // Preserve acknowledged state and original timestamp across polls while the condition stays active.
    const prevAlertsById = new Map<string, NetworkAlert>();
    for (const existing of aux.alerts) {
      prevAlertsById.set(existing.id, existing);
    }

    const nextAlerts: NetworkAlert[] = [];
    const newlyTriggered: NetworkAlert[] = [];

    for (const dev of devices) {
      if (!dev.online && !dev.isSelf) {
        aux.consecutiveFailures[dev.id] = (aux.consecutiveFailures[dev.id] ?? 0) + 1;
        const mutedUntil = aux.mutedDevices[dev.id];
        const isMuted = mutedUntil ? Date.parse(mutedUntil) > Date.now() : false;
        if (aux.consecutiveFailures[dev.id]! >= 2 && !isMuted) {
          const alertId = `net-offline-${dev.id}`;
          const prev = prevAlertsById.get(alertId);
          const alert: NetworkAlert = {
            id: alertId,
            deviceId: dev.id,
            deviceName: dev.name,
            title: `${dev.name} is offline`,
            summary: `Observed offline for ${aux.consecutiveFailures[dev.id]} consecutive polls.`,
            severity: "warning",
            ts: prev?.ts ?? nowIso,
            acknowledged: prev?.acknowledged ?? false,
          };
          nextAlerts.push(alert);
          if (!prev) newlyTriggered.push(alert);
        }
      } else {
        aux.consecutiveFailures[dev.id] = 0;
      }
      if (typeof dev.keyExpiryDays === "number" && dev.keyExpiryDays <= 14) {
        const alertId = `net-key-${dev.id}`;
        const prev = prevAlertsById.get(alertId);
        const alert: NetworkAlert = {
          id: alertId,
          deviceId: dev.id,
          deviceName: dev.name,
          title: `Tailscale key expires in ${dev.keyExpiryDays}d`,
          summary: `Re-authenticate ${dev.name} on Tailscale before expiry.`,
          severity: dev.keyExpiryDays <= 3 ? "critical" : "warning",
          ts: prev?.ts ?? nowIso,
          acknowledged: prev?.acknowledged ?? false,
        };
        nextAlerts.push(alert);
        if (!prev) newlyTriggered.push(alert);
      }
    }
    aux.alerts = nextAlerts;
    atomicWriteJson(auxPath(), aux);

    if (newlyTriggered.length > 0) {
      void dispatchAlertNotifications({
        source: "network",
        title:
          newlyTriggered.length === 1
            ? newlyTriggered[0]!.title
            : `${newlyTriggered.length} new network alerts`,
        summary: newlyTriggered.map((a) => a.title).join("; "),
        count: newlyTriggered.length,
        items: newlyTriggered.map((a) => ({
          id: a.id,
          title: a.title,
          severity: a.severity,
        })),
      });
    }

    return {
      history: aux.history,
      alerts: nextAlerts,
      uptimeHistory: aux.uptimeHistory,
    };
  });

  // Default circular layout for newly discovered devices
  const defaultPositions: Record<string, TopologyPosition> = {};
  devices.forEach((d, idx) => {
    if (d.isSelf) {
      defaultPositions[d.id] = { x: 460, y: 260 };
    } else {
      const angle = ((idx - 1) / Math.max(devices.length - 1, 1)) * Math.PI * 2;
      defaultPositions[d.id] = {
        x: Math.round(460 + Math.cos(angle) * 260),
        y: Math.round(260 + Math.sin(angle) * 165),
      };
    }
  });
  const layout = readTopologyLayout(defaultPositions);
  for (const [id, pos] of Object.entries(defaultPositions)) {
    if (!layout.positions[id]) layout.positions[id] = pos;
  }

  return {
    source: "live",
    generatedAt: nowIso,
    tailscale: tsResult.detection,
    host,
    devices,
    history,
    ollama,
    speedTests: speed.history,
    speedTestRunning: speed.running,
    speedTestCooldownSec: speed.cooldownSec,
    uptime: buildUptimeTimelines(devices, uptimeHistory, nowMs),
    alerts,
    topology: layout,
    push,
  };
}
