import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as botsStateGet } from "@/app/api/bots/state/route";
import { GET as networkStateGet } from "@/app/api/network/state/route";
import { POST as networkPingPost } from "@/app/api/network/ping/route";
import { GET as setupGet } from "@/app/api/setup/route";
import { POST as bootstrapPost } from "@/app/api/auth/bootstrap/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import {
  checkLoginRateLimit,
  getAuthState,
  resetLoginRateLimit,
  rotateIngestToken,
  SESSION_COOKIE,
  verifyIngestRequest,
  verifyPassphrase,
} from "@/lib/auth";

let tmpDir = "";

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-auth-test-"));
  process.env.DATA_DIR = tmpDir;
  process.env.DEMO_MODE = "true";
  delete process.env.DASHBOARD_PASSPHRASE;
  delete process.env.COMMAND_CENTER_PASSPHRASE;
  delete process.env.SESSION_SECRET;
  delete process.env.COMMAND_CENTER_SESSION_SECRET;
  delete process.env.BOT_INGEST_TOKEN;
  delete process.env.COMMAND_CENTER_INGEST_TOKEN;
  delete process.env.TRUST_PROXY;
  resetLoginRateLimit();
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Auth & unauthenticated endpoint protection", () => {
  it("requires bootstrap with no default password on a fresh DATA_DIR", () => {
    const state = getAuthState();
    expect(state.configured).toBe(false);
    expect(state.needsBootstrap).toBe(true);
    expect(state.sessionSecret.length).toBeGreaterThanOrEqual(32);
    expect(state.ingestToken.length).toBeGreaterThanOrEqual(24);
  });

  it("blocks unauthenticated reads and ping endpoints with 401", async () => {
    const netRes = await networkStateGet(new Request("http://127.0.0.1:3847/api/network/state"));
    expect(netRes.status).toBe(401);

    const botsRes = await botsStateGet(new Request("http://127.0.0.1:3847/api/bots/state"));
    expect(botsRes.status).toBe(401);

    const setupRes = await setupGet(new Request("http://127.0.0.1:3847/api/setup"));
    expect(setupRes.status).toBe(401);

    const pingRes = await networkPingPost(
      new Request("http://127.0.0.1:3847/api/network/ping", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ deviceId: "core-host" }),
      }),
    );
    expect(pingRes.status).toBe(401);
  });

  it("rejects weak passphrases, bootstraps securely, and allows authenticated reads", async () => {
    const weakRes = await bootstrapPost(
      new Request("http://127.0.0.1:3847/api/auth/bootstrap", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ passphrase: "short" }),
      }),
    );
    expect(weakRes.status).toBe(400);

    const okRes = await bootstrapPost(
      new Request("http://127.0.0.1:3847/api/auth/bootstrap", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ passphrase: "aurora-secure-passphrase-2026" }),
      }),
    );
    expect(okRes.status).toBe(200);
    const setCookie = okRes.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE}=`);
    const cookiePair = setCookie.split(";")[0] ?? "";

    // Verify private 0600 file permissions on auth.json
    const authFile = path.join(tmpDir, "auth.json");
    const mode = fs.statSync(authFile).mode & 0o777;
    expect(mode).toBe(0o600);

    // Wrong password rejected
    const badLogin = await loginPost(
      new Request("http://127.0.0.1:3847/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ passphrase: "wrong-passphrase-value" }),
      }),
    );
    expect(badLogin.status).toBe(401);

    // Authenticated requests succeed
    const netOk = await networkStateGet(
      new Request("http://127.0.0.1:3847/api/network/state", {
        headers: { Cookie: cookiePair },
      }),
    );
    expect(netOk.status).toBe(200);

    const botsOk = await botsStateGet(
      new Request("http://127.0.0.1:3847/api/bots/state", {
        headers: { Cookie: cookiePair },
      }),
    );
    expect(botsOk.status).toBe(200);

    // Leading/trailing whitespace is trimmed consistently with bootstrap
    expect(verifyPassphrase("  aurora-secure-passphrase-2026  ")).toBe(true);
  });

  it("supersedes env ingest token immediately on rotation and ignores spoofed forwarded IP headers", () => {
    process.env.COMMAND_CENTER_INGEST_TOKEN = "env_token_value_at_least_24_chars_long";
    const before = getAuthState();
    expect(before.ingestTokenSource).toBe("env");
    expect(
      verifyIngestRequest(
        new Request("http://127.0.0.1:3847/api/bots/ingest", {
          headers: { Authorization: `Bearer ${before.ingestToken}` },
        }),
      ),
    ).toBe(true);

    const rotated = rotateIngestToken();
    const after = getAuthState();
    expect(after.ingestToken).toBe(rotated);
    expect(after.ingestTokenSource).toBe("file");
    expect(
      verifyIngestRequest(
        new Request("http://127.0.0.1:3847/api/bots/ingest", {
          headers: { Authorization: `Bearer ${before.ingestToken}` },
        }),
      ),
    ).toBe(false);
    expect(
      verifyIngestRequest(
        new Request("http://127.0.0.1:3847/api/bots/ingest", {
          headers: { Authorization: `Bearer ${rotated}` },
        }),
      ),
    ).toBe(true);

    // Spoofing X-Forwarded-For must NOT bypass the 10-attempt login rate limit
    resetLoginRateLimit();
    const now = 1_760_000_000_000;
    for (let i = 0; i < 10; i += 1) {
      const res = checkLoginRateLimit(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          headers: { "x-forwarded-for": `203.0.113.${i + 1}` },
        }),
        now + i,
      );
      expect(res.allowed).toBe(true);
    }
    const blocked = checkLoginRateLimit(
      new Request("http://127.0.0.1:3847/api/auth/login", {
        headers: { "x-forwarded-for": "203.0.113.99" },
      }),
      now + 20,
    );
    expect(blocked.allowed).toBe(false);
  });
});
