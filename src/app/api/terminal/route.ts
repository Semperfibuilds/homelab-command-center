// SPDX-License-Identifier: MIT
import { execFile } from "node:child_process";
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

const ALLOWLISTED_COMMANDS: Record<string, { bin: string; args: string[]; label: string }> = {
  uptime: { bin: "uptime", args: [], label: "System uptime & load" },
  hostname: { bin: "hostname", args: [], label: "Host name" },
  uname: { bin: "uname", args: ["-a"], label: "Kernel & architecture" },
  disk: { bin: "df", args: ["-h"], label: "Disk usage" },
  memory: { bin: "free", args: ["-h"], label: "Memory usage" },
  tailscale_status: { bin: "tailscale", args: ["status"], label: "Tailscale status" },
  tailscale_serve: { bin: "tailscale", args: ["serve", "status"], label: "Tailscale Serve status" },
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
      const { stdout, stderr } = await execFileAsync(spec.bin, spec.args, {
        timeout: 5000,
        windowsHide: true,
      });
      return NextResponse.json(
        { ok: true, command: cmdId, output: (stdout || stderr || "(no output)").slice(0, 8000) },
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
