// SPDX-License-Identifier: MIT
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import {
  isAuthenticatedRequest,
  isFunnelRequest,
  isSameOriginRequest,
  NO_STORE_HEADERS,
  readCookie,
  sessionCookieOptions,
} from "@/lib/auth";
import { getRuntimeConfig } from "@/lib/config-store";
import { detectTailscaleNetwork } from "@/lib/tailscale";
import {
  appendTerminalAudit,
  enrollTotp,
  getTerminalStatus,
  getTotpRecord,
  isTerminalFeatureEnabled,
  isTerminalKilled,
  revokeAllTerminalSessions,
  revokeTerminalSession,
  setTerminalKillSwitch,
  TERMINAL_COOKIE,
  validateTerminalSession,
  verifyTerminalTotp,
} from "@/lib/terminal-auth";

const execFileAsync = promisify(execFile);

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

const TAILSCALE_SOCK_PATHS = [
  process.env.TAILSCALE_SOCK || "/run/tailscale/tailscaled.sock",
  "/var/run/tailscale/tailscaled.sock",
];

function isExecutableAvailable(candidate: string): boolean {
  if (!candidate) return false;
  if (candidate.includes("/") || candidate.includes("\\")) {
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return true;
    } catch {
      return fs.existsSync(candidate) && process.platform === "win32";
    }
  }
  const envPath = process.env.PATH || "";
  const dirs = envPath.split(path.delimiter).filter(Boolean);
  const extensions =
    process.platform === "win32"
      ? (process.env.PATHEXT || ".EXE;.CMD;.BAT").split(";").filter(Boolean)
      : [""];
  for (const dir of dirs) {
    for (const ext of extensions) {
      const full = path.join(dir, `${candidate}${ext}`);
      try {
        fs.accessSync(full, process.platform === "win32" ? fs.constants.F_OK : fs.constants.X_OK);
        return true;
      } catch {
        // Try next candidate
      }
    }
  }
  return false;
}

function resolveTailscaleBinary(): string | null {
  for (const bin of TAILSCALE_BIN_CANDIDATES) {
    if (isExecutableAvailable(bin)) {
      return bin;
    }
  }
  return null;
}

function hasTailscaleFallbackSource(): boolean {
  if (TAILSCALE_SOCK_PATHS.some((sock) => fs.existsSync(sock))) return true;
  if (process.env.TAILSCALE_API_KEY?.trim()) return true;
  if (
    process.env.TAILSCALE_OAUTH_CLIENT_ID?.trim() &&
    process.env.TAILSCALE_OAUTH_CLIENT_SECRET?.trim()
  ) {
    return true;
  }
  return false;
}

function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(sec / 86_400);
  const hours = Math.floor((sec % 86_400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = sec % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${mins}m`, `${secs}s`);
  return parts.join(" ");
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  const units = ["B", "KiB", "MiB", "GiB", "TiB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${Math.round(value)} ${units[unit]}` : `${value.toFixed(2)} ${units[unit]}`;
}

function runUptimeDiagnostic(): string {
  const uptimeSec = os.uptime();
  const [load1 = 0, load5 = 0, load15 = 0] = os.loadavg();
  const loadText =
    process.platform === "win32"
      ? "n/a (Windows)"
      : `${load1.toFixed(2)}, ${load5.toFixed(2)}, ${load15.toFixed(2)}`;
  return [
    `Host: ${os.hostname()}`,
    `Uptime: ${formatDuration(uptimeSec)} (${Math.round(uptimeSec)}s)`,
    `Load avg (1m, 5m, 15m): ${loadText}`,
    `CPUs: ${os.cpus().length}`,
  ].join("\n");
}

function runHostnameDiagnostic(): string {
  return os.hostname();
}

function runUnameDiagnostic(): string {
  const osType = typeof os.type === "function" ? os.type() : process.platform;
  const osVersion = typeof os.version === "function" ? os.version() : "";
  return [
    `${osType} ${os.hostname()} ${os.release()} ${os.arch()}`,
    `Platform: ${process.platform} (${os.platform()})`,
    osVersion ? `Version: ${osVersion}` : null,
    `Node: ${process.version}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function runMemoryDiagnostic(): string {
  const total = os.totalmem();
  const free = os.freemem();
  const used = Math.max(0, total - free);
  const usedPct = total > 0 ? ((used / total) * 100).toFixed(1) : "0.0";
  return [
    "Memory usage:",
    `  Total: ${formatBytes(total)}`,
    `  Used:  ${formatBytes(used)} (${usedPct}%)`,
    `  Free:  ${formatBytes(free)}`,
  ].join("\n");
}

function runDiskDiagnostic(): string {
  const target = process.platform === "win32" ? "C:\\" : "/";
  if (typeof fs.statfsSync === "function") {
    try {
      const stat = fs.statfsSync(target);
      const total = stat.blocks * stat.bsize;
      const free = stat.bfree * stat.bsize;
      const avail = stat.bavail * stat.bsize;
      const used = Math.max(0, total - free);
      const pct = total > 0 ? ((used / total) * 100).toFixed(1) : "0.0";
      return [
        `Disk usage for ${target}:`,
        `  Size:      ${formatBytes(total)}`,
        `  Used:      ${formatBytes(used)} (${pct}%)`,
        `  Available: ${formatBytes(avail)}`,
      ].join("\n");
    } catch (err) {
      return `Unable to read filesystem stats for ${target}: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  return `Filesystem stats unavailable on Node ${process.version}.`;
}

async function runTailscaleStatusDiagnostic(): Promise<string> {
  const bin = resolveTailscaleBinary();
  if (bin) {
    try {
      const { stdout, stderr } = await execFileAsync(bin, ["status"], {
        timeout: 5000,
        windowsHide: true,
      });
      if (stdout || stderr) {
        return stdout || stderr;
      }
    } catch {
      // Fall through to LocalAPI socket / API summary
    }
  }

  const config = getRuntimeConfig();
  const { detection, devices } = await detectTailscaleNetwork(
    config.deviceLabels,
    config.tailscaleTailnet,
  );
  if (!detection.connected) {
    return [
      `Tailscale CLI is not installed or unavailable on this host (${process.platform}/${process.arch}).`,
      detection.detail,
    ].join("\n");
  }

  const lines = [
    `Tailscale status (via ${detection.method}; CLI unavailable):`,
    `Tailnet: ${detection.tailnet || "-"}`,
    `Self:    ${detection.selfHost}`,
    `Devices: ${devices.length} (${devices.filter((d) => d.online).length} online)`,
  ];
  for (const dev of devices.slice(0, 32)) {
    const state = dev.online ? "online" : "offline";
    lines.push(
      `  ${(dev.ip || "-").padEnd(15)} ${dev.hostname.padEnd(24)} ${dev.os.padEnd(8)} ${state} (${dev.connection})`,
    );
  }
  return lines.join("\n");
}

async function runTailscaleServeDiagnostic(): Promise<string> {
  const bin = resolveTailscaleBinary();
  if (bin) {
    try {
      const { stdout, stderr } = await execFileAsync(bin, ["serve", "status"], {
        timeout: 5000,
        windowsHide: true,
      });
      return stdout || stderr || "No Tailscale Serve config active.";
    } catch {
      // Fall through to graceful message
    }
  }

  const config = getRuntimeConfig();
  const { detection } = await detectTailscaleNetwork(
    config.deviceLabels,
    config.tailscaleTailnet,
  );
  if (detection.serveActive || detection.serveUrl) {
    return [
      `Tailscale Serve status (CLI unavailable; detected via ${detection.method}):`,
      `  Serve active: ${detection.serveActive ? "yes" : "no"}`,
      `  Serve URL:    ${detection.serveUrl || "none"}`,
      `  Funnel:       ${detection.funnelActive ? "active" : "off"}`,
    ].join("\n");
  }

  return [
    `Tailscale CLI is not installed or unavailable on this host (${process.platform}/${process.arch}).`,
    "Detailed Tailscale Serve status requires the tailscale CLI binary on the host.",
    detection.detail,
  ].join("\n");
}

interface CommandSpec {
  label: string;
  available: () => boolean;
  run: () => Promise<string> | string;
}

const ALLOWLISTED_COMMANDS: Record<string, CommandSpec> = {
  uptime: {
    label: "System uptime & load",
    available: () => true,
    run: runUptimeDiagnostic,
  },
  hostname: {
    label: "Host name",
    available: () => true,
    run: runHostnameDiagnostic,
  },
  uname: {
    label: "Kernel & architecture",
    available: () => true,
    run: runUnameDiagnostic,
  },
  disk: {
    label: "Disk usage",
    available: () => true,
    run: runDiskDiagnostic,
  },
  memory: {
    label: "Memory usage",
    available: () => true,
    run: runMemoryDiagnostic,
  },
  tailscale_status: {
    label: "Tailscale status",
    available: () => Boolean(resolveTailscaleBinary()) || hasTailscaleFallbackSource(),
    run: runTailscaleStatusDiagnostic,
  },
  tailscale_serve: {
    label: "Tailscale Serve status",
    available: () => Boolean(resolveTailscaleBinary()),
    run: runTailscaleServeDiagnostic,
  },
};

function rejectFunnel(request: Request): NextResponse | null {
  if (isFunnelRequest(request)) {
    return NextResponse.json(
      { error: "Public Tailscale Funnel access to the terminal is permanently blocked." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
  return null;
}

function rejectUnauthorizedOwner(request: Request): NextResponse | null {
  const expectedOwner = process.env.TERMINAL_OWNER_LOGIN?.trim().toLowerCase();
  if (!expectedOwner || process.env.TRUST_PROXY !== "true") {
    return null;
  }
  const actualOwner = request.headers.get("tailscale-user-login")?.trim().toLowerCase();
  if (!actualOwner || actualOwner !== expectedOwner) {
    return NextResponse.json(
      { error: "Access denied: Tailscale identity does not match TERMINAL_OWNER_LOGIN." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
  return null;
}

export async function GET(request: Request) {
  const funnelBlock = rejectFunnel(request);
  if (funnelBlock) return funnelBlock;
  if (!isAuthenticatedRequest(request)) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  const ownerBlock = rejectUnauthorizedOwner(request);
  if (ownerBlock) return ownerBlock;

  const termCookie = readCookie(request, TERMINAL_COOKIE);
  return NextResponse.json(
    {
      ...getTerminalStatus(termCookie),
      commands: Object.entries(ALLOWLISTED_COMMANDS).map(([id, c]) => ({
        id,
        label: c.label,
        available: c.available(),
      })),
    },
    { headers: NO_STORE_HEADERS },
  );
}

export async function POST(request: Request) {
  const funnelBlock = rejectFunnel(request);
  if (funnelBlock) return funnelBlock;
  if (!isAuthenticatedRequest(request)) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin request denied" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
  const ownerBlock = rejectUnauthorizedOwner(request);
  if (ownerBlock) return ownerBlock;

  if (!isTerminalFeatureEnabled()) {
    return NextResponse.json(
      { error: "Web terminal is disabled (set TERMINAL_ENABLED=true to enable)." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  let body: { action?: unknown; code?: unknown; command?: unknown; account?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const termCookie = readCookie(request, TERMINAL_COOKIE);

  if (body.action === "enroll") {
    // Prevent re-enrollment from discarding an existing TOTP secret or bypassing persisted lockout.
    // An existing terminal session cookie alone is NOT sufficient to rotate an enrolled secret.
    const existing = getTotpRecord();
    if (existing) {
      if (!body.code) {
        return NextResponse.json(
          {
            error:
              "2FA is already enrolled. Provide a fresh valid 6-digit authenticator code to rotate it.",
          },
          { status: 403, headers: NO_STORE_HEADERS },
        );
      }
      const check = verifyTerminalTotp(String(body.code));
      if (!check.ok) {
        return NextResponse.json(
          { error: check.error, lockedUntilMs: check.lockedUntilMs },
          { status: check.lockedUntilMs ? 429 : 401, headers: NO_STORE_HEADERS },
        );
      }
    }
    const account =
      typeof body.account === "string" && body.account.trim()
        ? body.account.trim().slice(0, 80)
        : "owner@example.ts.net";
    const enrolled = enrollTotp(account);
    revokeAllTerminalSessions();
    const res = NextResponse.json({ ok: true, ...enrolled }, { headers: NO_STORE_HEADERS });
    res.cookies.set(TERMINAL_COOKIE, "", { ...sessionCookieOptions(request), maxAge: 0 });
    return res;
  }

  if (body.action === "unlock") {
    if (isTerminalKilled()) {
      return NextResponse.json(
        { error: "Terminal kill switch is active. Resume with a valid 2FA code first." },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }
    const result = verifyTerminalTotp(String(body.code ?? ""));
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, lockedUntilMs: result.lockedUntilMs },
        { status: result.lockedUntilMs ? 429 : 401, headers: NO_STORE_HEADERS },
      );
    }
    const res = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
    res.cookies.set(TERMINAL_COOKIE, result.sessionToken, {
      ...sessionCookieOptions(request),
      maxAge: 8 * 3600,
    });
    return res;
  }

  if (body.action === "lock") {
    revokeTerminalSession(termCookie);
    appendTerminalAudit("locked", "User locked terminal session");
    const res = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
    res.cookies.set(TERMINAL_COOKIE, "", { ...sessionCookieOptions(request), maxAge: 0 });
    return res;
  }

  if (body.action === "kill") {
    setTerminalKillSwitch(true, "Kill switch triggered from dashboard");
    const res = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
    res.cookies.set(TERMINAL_COOKIE, "", { ...sessionCookieOptions(request), maxAge: 0 });
    return res;
  }

  if (body.action === "resume") {
    const result = verifyTerminalTotp(String(body.code ?? ""));
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, lockedUntilMs: result.lockedUntilMs },
        { status: result.lockedUntilMs ? 429 : 401, headers: NO_STORE_HEADERS },
      );
    }
    setTerminalKillSwitch(false, "Resumed after fresh TOTP verification");
    const res = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
    res.cookies.set(TERMINAL_COOKIE, result.sessionToken, {
      ...sessionCookieOptions(request),
      maxAge: 8 * 3600,
    });
    return res;
  }

  if (body.action === "exec") {
    if (!isTerminalFeatureEnabled()) {
      return NextResponse.json(
        { error: "Web terminal execution is disabled (set TERMINAL_ENABLED=true to enable)." },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }
    if (!validateTerminalSession(termCookie)) {
      return NextResponse.json(
        { error: "Terminal is locked. Verify your 6-digit 2FA code first." },
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }
    const cmdId = typeof body.command === "string" ? body.command : "";
    const spec = ALLOWLISTED_COMMANDS[cmdId];
    if (!spec) {
      return NextResponse.json(
        { error: "Command is not in the host diagnostic allowlist." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    appendTerminalAudit("exec", `Executed allowlisted diagnostic: ${cmdId}`);
    try {
      const output = await spec.run();
      return NextResponse.json(
        { ok: true, command: cmdId, output: (output || "(no output)").slice(0, 8000) },
        { headers: NO_STORE_HEADERS },
      );
    } catch (err) {
      return NextResponse.json(
        {
          ok: false,
          command: cmdId,
          output: err instanceof Error ? err.message : "Command failed",
        },
        { headers: NO_STORE_HEADERS },
      );
    }
  }

  return NextResponse.json(
    { error: "Unsupported terminal action" },
    { status: 400, headers: NO_STORE_HEADERS },
  );
}
