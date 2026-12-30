import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as bootstrapPost } from "@/app/api/auth/bootstrap/route";
import { GET as terminalGet, POST as terminalPost } from "@/app/api/terminal/route";
import {
  computeTotpCode,
  enrollTotp,
  getTotpRecord,
  revokeAllTerminalSessions,
  TERMINAL_COOKIE,
  validateTerminalSession,
  verifyTerminalTotp,
} from "@/lib/terminal-auth";

let tmpDir = "";

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-totp-test-"));
  process.env.DATA_DIR = tmpDir;
  delete process.env.DASHBOARD_PASSPHRASE;
  delete process.env.SESSION_SECRET;
  delete process.env.TERMINAL_ENABLED;
  delete process.env.TERMINAL_OWNER_LOGIN;
  delete process.env.TRUST_PROXY;
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Terminal 2FA TOTP persistent lockout & replay protection", () => {
  it("persists failures, lockout deadline, and replay protection to disk across reloads", () => {
    const { secret } = enrollTotp("operator@aurora-lab.example.ts.net");
    const baseNow = 1_760_000_000_000;

    // 5 consecutive invalid attempts trigger persisted lockout
    for (let i = 0; i < 5; i += 1) {
      const attempt = verifyTerminalTotp("000000", baseNow + i * 1000);
      expect(attempt.ok).toBe(false);
    }

    // Re-read record straight from disk (simulating server restart)
    const persisted = getTotpRecord();
    expect(persisted).not.toBeNull();
    expect(persisted!.failures).toBeGreaterThanOrEqual(5);
    expect(persisted!.lockoutUntilMs).toBeGreaterThan(baseNow);

    // Even a valid code MUST be rejected while locked out
    const stepNow = Math.floor((baseNow + 10_000) / 1000 / 30);
    const validCodeDuringLock = computeTotpCode(secret, stepNow);
    const blocked = verifyTerminalTotp(validCodeDuringLock, baseNow + 10_000);
    expect(blocked.ok).toBe(false);

    // After lockout expires, valid code succeeds once and replay of same step fails
    const afterLock = persisted!.lockoutUntilMs + 60_000;
    const afterStep = Math.floor(afterLock / 1000 / 30);
    const validAfter = computeTotpCode(secret, afterStep);

    const firstOk = verifyTerminalTotp(validAfter, afterLock);
    expect(firstOk.ok).toBe(true);

    const replayAttempt = verifyTerminalTotp(validAfter, afterLock + 5000);
    expect(replayAttempt.ok).toBe(false);
  });

  it("blocks Tailscale Funnel proxied requests on /api/terminal with 403", async () => {
    const boot = await bootstrapPost(
      new Request("http://127.0.0.1:3847/api/auth/bootstrap", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ passphrase: "aurora-terminal-test-passphrase" }),
      }),
    );
    const cookiePair = (boot.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

    const normalRes = await terminalGet(
      new Request("http://127.0.0.1:3847/api/terminal", {
        headers: { Cookie: cookiePair },
      }),
    );
    expect(normalRes.status).toBe(200);

    const funnelRes = await terminalGet(
      new Request("http://127.0.0.1:3847/api/terminal", {
        headers: {
          Cookie: cookiePair,
          "Tailscale-Funnel-Request": "?1",
        },
      }),
    );
    expect(funnelRes.status).toBe(403);

    // Rejects enroll and kill when TERMINAL_ENABLED=false
    process.env.TERMINAL_ENABLED = "false";
    const disabledEnroll = await terminalPost(
      new Request("http://127.0.0.1:3847/api/terminal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ action: "enroll" }),
      }),
    );
    expect(disabledEnroll.status).toBe(403);

    const disabledKill = await terminalPost(
      new Request("http://127.0.0.1:3847/api/terminal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ action: "kill" }),
      }),
    );
    expect(disabledKill.status).toBe(403);

    // First-time enrollment works when enabled, but subsequent re-enrollment without fresh code is blocked
    process.env.TERMINAL_ENABLED = "true";
    const firstEnroll = await terminalPost(
      new Request("http://127.0.0.1:3847/api/terminal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ action: "enroll" }),
      }),
    );
    expect(firstEnroll.status).toBe(200);

    const bypassEnroll = await terminalPost(
      new Request("http://127.0.0.1:3847/api/terminal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ action: "enroll" }),
      }),
    );
    expect(bypassEnroll.status).toBe(403);
  });

  it("revokes terminal sessions on revokeAllTerminalSessions and requires fresh TOTP to rotate (M-02)", async () => {
    process.env.TERMINAL_ENABLED = "true";
    const boot = await bootstrapPost(
      new Request("http://127.0.0.1:3847/api/auth/bootstrap", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ passphrase: "aurora-terminal-test-passphrase" }),
      }),
    );
    const cookiePair = (boot.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

    const { secret } = enrollTotp("operator@example.ts.net");
    const nowMs = Date.now();
    const step = Math.floor(nowMs / 1000 / 30);
    const unlock = verifyTerminalTotp(computeTotpCode(secret, step), nowMs);
    expect(unlock.ok).toBe(true);
    const termToken = unlock.ok ? unlock.sessionToken : "";
    expect(validateTerminalSession(termToken, nowMs)).toBe(true);

    // Existing hcc_term_sess alone must NOT allow rotating the TOTP secret
    const rotateWithoutCode = await terminalPost(
      new Request("http://127.0.0.1:3847/api/terminal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `${cookiePair}; ${TERMINAL_COOKIE}=${termToken}`,
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ action: "enroll" }),
      }),
    );
    expect(rotateWithoutCode.status).toBe(403);
    expect(validateTerminalSession(termToken, nowMs)).toBe(true);

    // Direct revokeAllTerminalSessions invalidates old tokens
    revokeAllTerminalSessions();
    expect(validateTerminalSession(termToken, nowMs)).toBe(false);

    // Rotating with a fresh valid code succeeds and invalidates prior sessions
    const enrolled2 = enrollTotp("operator@example.ts.net");
    const oldSessionRes = verifyTerminalTotp(computeTotpCode(enrolled2.secret, step - 1), nowMs);
    expect(oldSessionRes.ok).toBe(true);
    const oldToken = oldSessionRes.ok ? oldSessionRes.sessionToken : "";
    expect(validateTerminalSession(oldToken, nowMs)).toBe(true);

    const rotateWithCode = await terminalPost(
      new Request("http://127.0.0.1:3847/api/terminal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `${cookiePair}; ${TERMINAL_COOKIE}=${oldToken}`,
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({
          action: "enroll",
          code: computeTotpCode(enrolled2.secret, step),
        }),
      }),
    );
    expect(rotateWithCode.status).toBe(200);
    expect(rotateWithCode.headers.getSetCookie().join("\n")).toContain(`${TERMINAL_COOKIE}=`);
    expect(validateTerminalSession(oldToken, nowMs)).toBe(false);
  });

  it("enforces TERMINAL_OWNER_LOGIN against Tailscale-User-Login when TRUST_PROXY=true (M-03)", async () => {
    const boot = await bootstrapPost(
      new Request("http://127.0.0.1:3847/api/auth/bootstrap", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ passphrase: "aurora-terminal-test-passphrase" }),
      }),
    );
    const cookiePair = (boot.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

    process.env.TERMINAL_OWNER_LOGIN = "Owner@Example.ts.net";
    process.env.TRUST_PROXY = "true";

    const missingHeader = await terminalGet(
      new Request("http://127.0.0.1:3847/api/terminal", {
        headers: { Cookie: cookiePair },
      }),
    );
    expect(missingHeader.status).toBe(403);

    const wrongOwner = await terminalGet(
      new Request("http://127.0.0.1:3847/api/terminal", {
        headers: {
          Cookie: cookiePair,
          "Tailscale-User-Login": "other@example.ts.net",
        },
      }),
    );
    expect(wrongOwner.status).toBe(403);

    const matchedOwner = await terminalGet(
      new Request("http://127.0.0.1:3847/api/terminal", {
        headers: {
          Cookie: cookiePair,
          "Tailscale-User-Login": "owner@example.ts.net",
        },
      }),
    );
    expect(matchedOwner.status).toBe(200);
  });
});
