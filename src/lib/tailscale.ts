// SPDX-License-Identifier: MIT
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import { promisify } from "node:util";
import { validateOllamaUrl } from "./ssrf";
import type { DeviceKind, HomelabDevice, OllamaStatus, TailscaleDetection } from "./types";

const execFileAsync = promisify(execFile);

const TAILSCALE_SOCK_PATHS = [
  process.env.TAILSCALE_SOCK || "/run/tailscale/tailscaled.sock",
  "/var/run/tailscale/tailscaled.sock",
];

const TAILSCALE_BIN_CANDIDATES = [
  process.env.TAILSCALE_BIN || "",
  "tailscale",
  "/usr/bin/tailscale",
  "/usr/local/bin/tailscale",
  "/opt/homebrew/bin/tailscale",
  "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
  "C:\\Program Files\\Tailscale\\tailscale.exe",
  "C:\\Program Files (x86)\\Tailscale\\tailscale.exe",
].filter(Boolean);

interface RawTailscalePeer {
  ID?: string;
  HostName?: string;
  DNSName?: string;
  OS?: string;
  TailscaleIPs?: string[];
  Online?: boolean;
  CurAddr?: string;
  Relay?: string;
  RxBytes?: number;
  TxBytes?: number;
  LastSeen?: string;
  KeyExpiry?: string;
  Tags?: string[];
}

interface RawTailscaleStatus {
  BackendState?: string;
  MagicDNSSuffix?: string;
  Self?: RawTailscalePeer;
  Peer?: Record<string, RawTailscalePeer>;
}

function classifyDevice(osName: string, hostname: string, tags: string[]): {
  kind: DeviceKind;
  group: HomelabDevice["group"];
} {
  const o = osName.toLowerCase();
  const h = hostname.toLowerCase();
  const t = tags.join(" ").toLowerCase();

  if (o.includes("android") || o.includes("ios")) {
    if (h.includes("ipad") || h.includes("tab") || h.includes("slate")) {
      return { kind: "tablet", group: "mobile" };
    }
    return { kind: "phone", group: "mobile" };
  }
  if (h.includes("nas") || h.includes("truenas") || h.includes("synology")) {
    return { kind: "nas", group: "servers" };
  }
  if (h.includes("pi") || h.includes("raspi") || t.includes("arm")) {
    return { kind: "sbc", group: "servers" };
  }
  if (h.includes("gpu") || t.includes("ollama") || t.includes("gpu")) {
    return { kind: "gpu", group: "servers" };
  }
  if (o.includes("linux") && !h.includes("laptop") && !h.includes("book")) {
    return { kind: "server", group: "servers" };
  }
  if (o.includes("macos") || h.includes("laptop") || h.includes("book")) {
    return { kind: "laptop", group: "computers" };
  }
  return { kind: "workstation", group: "computers" };
}

function computeKeyExpiryDays(iso: string | undefined): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed) || parsed <= 0) return null;
  const days = Math.round((parsed - Date.now()) / 86_400_000);
  if (days > 3650 || days < -365) return null;
  return days;
}

function normalizePeer(
  peer: RawTailscalePeer,
  isSelf: boolean,
  deviceLabels: Record<string, string>,
): HomelabDevice {
  const hostname = (peer.HostName || peer.DNSName?.split(".")[0] || "node").trim();
  const id = hostname.toLowerCase().replace(/[^a-z0-9-]+/g, "-") || "node";
  const ips = Array.isArray(peer.TailscaleIPs) ? peer.TailscaleIPs : [];
  const ipv4 = ips.find((ip) => net.isIPv4(ip)) || ips[0] || "";
  const ipv6 = ips.find((ip) => net.isIPv6(ip));
  const osName = (peer.OS || "linux").toLowerCase();
  const tags = Array.isArray(peer.Tags) ? peer.Tags.map((t) => t.replace(/^tag:/, "")) : [];
  const { kind, group } = classifyDevice(osName, hostname, tags);
  const online = isSelf ? true : Boolean(peer.Online);
  const connection: HomelabDevice["connection"] = isSelf
    ? "self"
    : !online
      ? "offline"
      : peer.CurAddr
        ? "direct"
        : peer.Relay
          ? "relay"
          : "direct";

  const dnsClean = peer.DNSName ? peer.DNSName.replace(/\.$/, "") : "";
  const dnsLower = dnsClean.toLowerCase();
  const rawId = peer.ID?.trim() || "";
  const customLabel =
    deviceLabels[hostname.toLowerCase()] ||
    deviceLabels[id] ||
    (rawId ? deviceLabels[rawId] || deviceLabels[rawId.toLowerCase()] : undefined) ||
    (ipv4 ? deviceLabels[ipv4] || deviceLabels[ipv4.toLowerCase()] : undefined) ||
    (dnsLower ? deviceLabels[dnsLower] : undefined);

  return {
    id,
    name: hostname,
    hostname,
    subtitle: customLabel || `${osName} · ${connection === "relay" ? `DERP (${peer.Relay})` : connection}`,
    ip: ipv4,
    ipv6,
    dnsName: dnsClean || undefined,
    os: osName,
    kind,
    group,
    online,
    isSelf,
    connection,
    relayRegion: peer.Relay || undefined,
    latencyMs: isSelf ? 0.3 : null,
    rxBytes: typeof peer.RxBytes === "number" ? peer.RxBytes : 0,
    txBytes: typeof peer.TxBytes === "number" ? peer.TxBytes : 0,
    lastSeen: peer.LastSeen || new Date().toISOString(),
    keyExpiryDays: computeKeyExpiryDays(peer.KeyExpiry),
    tags: isSelf ? ["self", ...tags] : tags,
    controls: ["ping"],
  };
}

function queryLocalSocket(socketPath: string): Promise<RawTailscaleStatus | null> {
  return new Promise((resolve) => {
    if (!fs.existsSync(socketPath)) {
      resolve(null);
      return;
    }
    const req = http.request(
      {
        socketPath,
        path: "/localapi/v0/status",
        method: "GET",
        headers: { Host: "local-tailscaled.sock" },
        timeout: 3000,
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          resolve(null);
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")) as RawTailscaleStatus);
          } catch {
            resolve(null);
          }
        });
      },
    );
    req.on("error", () => resolve(null));
    req.on("timeout", () => {
      req.destroy();
      resolve(null);
    });
    req.end();
  });
}

async function queryTailscaleServeStatus(
  preferredBin?: string,
): Promise<{ serveActive: boolean; serveUrl: string | null; funnelActive: boolean }> {
  const bins = preferredBin
    ? [preferredBin, ...TAILSCALE_BIN_CANDIDATES.filter((b) => b !== preferredBin)]
    : TAILSCALE_BIN_CANDIDATES;

  for (const bin of bins) {
    try {
      const serveOut = await execFileAsync(bin, ["serve", "status", "--json"], {
        timeout: 3000,
        windowsHide: true,
      });
      const serveJson = JSON.parse(serveOut.stdout) as {
        Web?: Record<string, unknown>;
        AllowFunnel?: Record<string, boolean>;
      };
      const webKeys = Object.keys(serveJson.Web ?? {});
      const serveActive = webKeys.length > 0;
      const serveUrl = serveActive ? `https://${webKeys[0]}/` : null;
      const funnelActive = Object.values(serveJson.AllowFunnel ?? {}).some(Boolean);
      return { serveActive, serveUrl, funnelActive };
    } catch {
      continue;
    }
  }
  return { serveActive: false, serveUrl: null, funnelActive: false };
}

async function queryTailscaleCli(): Promise<{
  status: RawTailscaleStatus | null;
  serveActive: boolean;
  serveUrl: string | null;
  funnelActive: boolean;
}> {
  for (const bin of TAILSCALE_BIN_CANDIDATES) {
    try {
      const { stdout } = await execFileAsync(bin, ["status", "--json"], {
        timeout: 4000,
        windowsHide: true,
      });
      const status = JSON.parse(stdout) as RawTailscaleStatus;
      const serve = await queryTailscaleServeStatus(bin);
      return { status, ...serve };
    } catch {
      continue;
    }
  }
  return { status: null, serveActive: false, serveUrl: null, funnelActive: false };
}

function normalizeHostToken(value: string | undefined): string {
  return (value || "").replace(/\.$/, "").trim().toLowerCase();
}

function getLocalInterfaceIps(): Set<string> {
  const ips = new Set<string>();
  try {
    const nets = os.networkInterfaces();
    for (const entries of Object.values(nets)) {
      for (const entry of entries ?? []) {
        if (!entry.internal && entry.address) {
          ips.add(entry.address.trim().toLowerCase());
        }
      }
    }
  } catch {
    // Ignore interface enumeration failures
  }
  return ips;
}

function findSelfApiDeviceIndex(
  devices: { hostname?: string; name?: string; addresses?: string[] }[],
  localHostname = os.hostname(),
  localIps = getLocalInterfaceIps(),
): number {
  const localLower = normalizeHostToken(localHostname);
  const localShort = localLower.split(".")[0] || "";

  if (localLower) {
    const exactIdx = devices.findIndex((d) => {
      const hostLower = normalizeHostToken(d.hostname);
      const dnsLower = normalizeHostToken(d.name);
      return (hostLower && hostLower === localLower) || (dnsLower && dnsLower === localLower);
    });
    if (exactIdx !== -1) return exactIdx;
  }

  if (localIps.size > 0) {
    const ipIdx = devices.findIndex(
      (d) =>
        Array.isArray(d.addresses) &&
        d.addresses.some((addr) => addr && localIps.has(addr.trim().toLowerCase())),
    );
    if (ipIdx !== -1) return ipIdx;
  }

  if (localShort && localShort !== "localhost") {
    const shortIdx = devices.findIndex((d) => {
      const hostLower = normalizeHostToken(d.hostname);
      const dnsShort = normalizeHostToken(d.name).split(".")[0] || "";
      return hostLower === localShort || dnsShort === localShort;
    });
    if (shortIdx !== -1) return shortIdx;
  }

  return -1;
}

export async function queryTailscaleApi(
  tailnetOverride: string,
  deviceLabels: Record<string, string> = {},
): Promise<{
  method: "api" | "oauth";
  tailnet: string;
  devices: HomelabDevice[];
} | null> {
  const apiKey = process.env.TAILSCALE_API_KEY?.trim() || "";
  const oauthId = process.env.TAILSCALE_OAUTH_CLIENT_ID?.trim() || "";
  const oauthSecret = process.env.TAILSCALE_OAUTH_CLIENT_SECRET?.trim() || "";
  const tailnet = (tailnetOverride || process.env.TAILSCALE_TAILNET?.trim() || "-").trim();

  let bearer = apiKey;
  let method: "api" | "oauth" = "api";

  if (!bearer && oauthId && oauthSecret) {
    method = "oauth";
    try {
      const body = new URLSearchParams({
        client_id: oauthId,
        client_secret: oauthSecret,
      });
      const tokenRes = await fetch("https://api.tailscale.com/api/v2/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: AbortSignal.timeout(5000),
      });
      if (!tokenRes.ok) return null;
      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      if (!tokenJson.access_token) return null;
      bearer = tokenJson.access_token;
    } catch {
      return null;
    }
  }

  if (!bearer) return null;

  try {
    const res = await fetch(
      `https://api.tailscale.com/api/v2/tailnet/${encodeURIComponent(tailnet)}/devices`,
      {
        headers: { Authorization: `Bearer ${bearer}` },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      devices?: {
        id?: string;
        hostname?: string;
        name?: string;
        os?: string;
        addresses?: string[];
        lastSeen?: string;
        expires?: string;
        tags?: string[];
      }[];
    };
    const rawDevices = json.devices ?? [];
    const selfIndex = findSelfApiDeviceIndex(rawDevices);
    const nowMs = Date.now();
    const devices = rawDevices.map((d, idx) => {
      const lastMs = d.lastSeen ? Date.parse(d.lastSeen) : 0;
      const online = Number.isFinite(lastMs) && nowMs - lastMs < 5 * 60_000;
      return normalizePeer(
        {
          ID: d.id,
          HostName: d.hostname || d.name?.split(".")[0],
          DNSName: d.name,
          OS: d.os,
          TailscaleIPs: d.addresses,
          Online: online,
          LastSeen: d.lastSeen,
          KeyExpiry: d.expires,
          Tags: d.tags,
        },
        idx === selfIndex,
        deviceLabels,
      );
    });
    if (selfIndex > 0) {
      const [selfDev] = devices.splice(selfIndex, 1);
      if (selfDev) devices.unshift(selfDev);
    }
    return { method, tailnet, devices };
  } catch {
    return null;
  }
}

export async function detectTailscaleNetwork(
  deviceLabels: Record<string, string> = {},
  tailnetOverride = "",
): Promise<{ detection: TailscaleDetection; devices: HomelabDevice[] }> {
  // 1. Try local tailscaled Unix socket
  for (const sock of TAILSCALE_SOCK_PATHS) {
    const status = await queryLocalSocket(sock);
    if (status && status.BackendState === "Running" && status.Self) {
      const devices: HomelabDevice[] = [normalizePeer(status.Self, true, deviceLabels)];
      for (const peer of Object.values(status.Peer ?? {})) {
        devices.push(normalizePeer(peer, false, deviceLabels));
      }
      const tailnet = status.MagicDNSSuffix || "tailnet.ts.net";
      const serve = await queryTailscaleServeStatus();
      return {
        detection: {
          connected: true,
          method: "socket",
          tailnet,
          selfHost: status.Self.HostName || os.hostname(),
          serveActive: serve.serveActive,
          serveUrl:
            serve.serveUrl ||
            (status.Self.DNSName ? `https://${status.Self.DNSName.replace(/\.$/, "")}/` : null),
          funnelActive: serve.funnelActive,
          peerCount: devices.length,
          detail: `Auto-detected ${devices.length} devices via local tailscaled socket.`,
        },
        devices,
      };
    }
  }

  // 2. Try local Tailscale CLI
  const cli = await queryTailscaleCli();
  if (cli.status && cli.status.BackendState === "Running" && cli.status.Self) {
    const devices: HomelabDevice[] = [normalizePeer(cli.status.Self, true, deviceLabels)];
    for (const peer of Object.values(cli.status.Peer ?? {})) {
      devices.push(normalizePeer(peer, false, deviceLabels));
    }
    const tailnet = cli.status.MagicDNSSuffix || "tailnet.ts.net";
    return {
      detection: {
        connected: true,
        method: "cli",
        tailnet,
        selfHost: cli.status.Self.HostName || os.hostname(),
        serveActive: cli.serveActive,
        serveUrl:
          cli.serveUrl ||
          (cli.status.Self.DNSName ? `https://${cli.status.Self.DNSName.replace(/\.$/, "")}/` : null),
        funnelActive: cli.funnelActive,
        peerCount: devices.length,
        detail: `Auto-detected ${devices.length} devices via Tailscale CLI.`,
      },
      devices,
    };
  }

  // 3. Try optional Tailscale API key or OAuth client
  const api = await queryTailscaleApi(tailnetOverride, deviceLabels);
  if (api) {
    const selfDevice = api.devices.find((d) => d.isSelf);
    return {
      detection: {
        connected: true,
        method: api.method,
        tailnet: api.tailnet,
        selfHost: selfDevice?.hostname || os.hostname(),
        serveActive: false,
        serveUrl: null,
        funnelActive: false,
        peerCount: api.devices.length,
        detail: `Connected via Tailscale ${api.method === "oauth" ? "OAuth client" : "API key"} (${api.devices.length} devices).`,
      },
      devices: api.devices,
    };
  }

  return {
    detection: {
      connected: false,
      method: "none",
      tailnet: "",
      selfHost: os.hostname(),
      serveActive: false,
      serveUrl: null,
      funnelActive: false,
      peerCount: 0,
      detail: "Tailscale CLI/socket not detected on this machine. Install Tailscale or provide an optional API key / OAuth client.",
    },
    devices: [],
  };
}

let prevCpuIdle = 0;
let prevCpuTotal = 0;

export function collectLocalHostStats() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.irq + cpu.times.idle;
  }

  let cpuPct = 12.0;
  if (prevCpuTotal > 0 && total > prevCpuTotal) {
    const deltaIdle = idle - prevCpuIdle;
    const deltaTotal = total - prevCpuTotal;
    cpuPct = Math.round(((1 - deltaIdle / deltaTotal) * 100) * 10) / 10;
  } else {
    const load1 = os.loadavg()[0] ?? 0;
    cpuPct = Math.min(100, Math.round(((load1 / Math.max(cpus.length, 1)) * 100) * 10) / 10);
  }
  prevCpuIdle = idle;
  prevCpuTotal = total;

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);
  const ramPct = Math.round((usedMem / Math.max(totalMem, 1)) * 1000) / 10;

  let diskPct = 0;
  try {
    const stat = fs.statfsSync(process.platform === "win32" ? "C:\\" : "/");
    const totalBytes = stat.blocks * stat.bsize;
    const availBytes = stat.bavail * stat.bsize;
    if (totalBytes > 0) {
      diskPct = Math.round(((totalBytes - availBytes) / totalBytes) * 1000) / 10;
    }
  } catch {
    diskPct = 0;
  }

  return {
    name: os.hostname(),
    os: process.platform,
    arch: process.arch,
    cpuPct: Math.max(0, Math.min(100, cpuPct)),
    ramPct: Math.max(0, Math.min(100, ramPct)),
    ramUsedGb: Math.round((usedMem / 1024 ** 3) * 10) / 10,
    ramTotalGb: Math.round((totalMem / 1024 ** 3) * 10) / 10,
    diskPct: Math.max(0, Math.min(100, diskPct)),
    uptimeSec: Math.round(os.uptime()),
  };
}

export async function pingIpAddress(ip: string): Promise<{
  reachable: boolean;
  latencyMs: number | null;
}> {
  const clean = ip.trim();
  if (!net.isIP(clean)) {
    throw new Error("Invalid IP address for ping");
  }
  const args =
    process.platform === "win32"
      ? ["-n", "1", "-w", "1000", clean]
      : process.platform === "darwin"
        ? ["-c", "1", "-W", "1000", clean]
        : ["-c", "1", "-W", "1", clean];

  try {
    const { stdout } = await execFileAsync("ping", args, {
      timeout: 3000,
      windowsHide: true,
    });
    if (process.platform === "win32" && !stdout.toUpperCase().includes("TTL=")) {
      return { reachable: false, latencyMs: null };
    }
    const match = /time[=<]\s*([\d.]+)\s*ms/i.exec(stdout);
    const latencyMs = match ? Math.round(Number(match[1]) * 10) / 10 : null;
    return { reachable: true, latencyMs };
  } catch {
    return { reachable: false, latencyMs: null };
  }
}

async function probeSingleOllama(
  baseUrl: string,
  hostLabelOverride?: string,
  timeoutMs = 2000,
): Promise<OllamaStatus | null> {
  try {
    const check = validateOllamaUrl(baseUrl);
    if (!check.ok || !check.normalized || check.normalized === "auto" || check.normalized === "off") {
      return null;
    }
    const targetUrl = check.normalized;
    const parsed = new URL(targetUrl);
    const [tagsRes, psRes] = await Promise.all([
      fetch(`${targetUrl}/api/tags`, {
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      }),
      fetch(`${targetUrl}/api/ps`, {
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      }).catch(() => null),
    ]);
    if (!tagsRes.ok) {
      return null;
    }
    const tagsJson = (await tagsRes.json()) as {
      models?: { name?: string; size?: number; details?: { quantization_level?: string } }[];
    };
    const loadedNames = new Set<string>();
    if (psRes && psRes.ok) {
      const psJson = (await psRes.json()) as { models?: { name?: string }[] };
      for (const m of psJson.models ?? []) {
        if (m.name) loadedNames.add(m.name);
      }
    }
    const models = (tagsJson.models ?? []).map((m) => ({
      name: m.name || "model",
      sizeGb: Math.round(((m.size || 0) / 1024 ** 3) * 10) / 10,
      quantization: m.details?.quantization_level,
      loaded: loadedNames.has(m.name || ""),
    }));
    return {
      available: true,
      url: targetUrl,
      hostLabel:
        hostLabelOverride ||
        (parsed.hostname === "127.0.0.1" ? os.hostname() : parsed.hostname),
      models,
      lastSpeedTest: null,
    };
  } catch {
    return null;
  }
}

export async function probeOllama(
  setting: string,
  peerCandidates: { ip: string; name?: string }[] = [],
): Promise<OllamaStatus> {
  const clean = (setting || "auto").trim();
  if (clean.toLowerCase() === "off" || clean.toLowerCase() === "none") {
    return { available: false, url: "", hostLabel: "", models: [], lastSpeedTest: null };
  }

  if (clean.toLowerCase() !== "auto") {
    const check = validateOllamaUrl(clean);
    if (!check.ok || !check.normalized || check.normalized === "auto" || check.normalized === "off") {
      return { available: false, url: "", hostLabel: "", models: [], lastSpeedTest: null };
    }
    const explicitUrl = check.normalized;
    const hit = await probeSingleOllama(explicitUrl);
    if (hit) return hit;
    try {
      const parsed = new URL(explicitUrl);
      return { available: false, url: explicitUrl, hostLabel: parsed.hostname, models: [], lastSpeedTest: null };
    } catch {
      return { available: false, url: "", hostLabel: "", models: [], lastSpeedTest: null };
    }
  }

  // Auto mode: check localhost first, then probe online Tailscale peers on port 11434.
  const localHit = await probeSingleOllama("http://127.0.0.1:11434", undefined, 1200);
  if (localHit) return localHit;

  const validPeers = peerCandidates
    .filter((p) => p.ip && /^[0-9a-fA-F.:]+$/.test(p.ip) && p.ip !== "127.0.0.1")
    .slice(0, 6);

  if (validPeers.length > 0) {
    const peerResults = await Promise.all(
      validPeers.map((peer) => {
        const host = peer.ip.includes(":") ? `[${peer.ip}]` : peer.ip;
        return probeSingleOllama(`http://${host}:11434`, peer.name || peer.ip, 1200);
      }),
    );
    const firstPeer = peerResults.find((res) => res !== null);
    if (firstPeer) return firstPeer;
  }

  return {
    available: false,
    url: "http://127.0.0.1:11434",
    hostLabel: os.hostname(),
    models: [],
    lastSpeedTest: null,
  };
}
