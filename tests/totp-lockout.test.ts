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
  verifyTerminalTotp,
} from "@/lib/terminal-auth";

let tmpDir = "";

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-totp-test-"));
  process.env.DATA_DIR = tmpDir;
  delete process.env.DASHBOARD_PASSPHRASE;
  delete process.env.SESSION_SECRET;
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

    // First-time enrollment works, but subsequent re-enrollment without unlock/code is blocked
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
});
