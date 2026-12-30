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
  getClientIp,
  isSameOriginRequest,
  requestIsHttps,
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

  it("enforces same-origin checks against spoofed forwarded host, referer, scheme, and sec-fetch-site (H-03)", () => {
    // X-Forwarded-Host must be ignored when TRUST_PROXY is unset or false
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            Origin: "https://evil.example",
            "X-Forwarded-Host": "evil.example",
          },
        }),
      ),
    ).toBe(false);

    process.env.TRUST_PROXY = "false";
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            Origin: "http://evil.example",
            "X-Forwarded-Host": "evil.example",
          },
        }),
      ),
    ).toBe(false);

    // Missing Origin must fall back to Referer validation
    delete process.env.TRUST_PROXY;
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            Referer: "https://evil.example/csrf.html",
          },
        }),
      ),
    ).toBe(false);
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            Referer: "http://127.0.0.1:3847/settings",
          },
        }),
      ),
    ).toBe(true);
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            Referer: "not-a-valid-url",
          },
        }),
      ),
    ).toBe(false);

    // Scheme mismatches must be rejected
    expect(
      isSameOriginRequest(
        new Request("https://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            Origin: "http://127.0.0.1:3847",
          },
        }),
      ),
    ).toBe(false);
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            Origin: "https://127.0.0.1:3847",
          },
        }),
      ),
    ).toBe(false);

    // Sec-Fetch-Site enforcement
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            Origin: "http://127.0.0.1:3847",
            "Sec-Fetch-Site": "cross-site",
          },
        }),
      ),
    ).toBe(false);
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            "Sec-Fetch-Site": "same-site",
          },
        }),
      ),
    ).toBe(false);
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            "Sec-Fetch-Site": "same-origin",
          },
        }),
      ),
    ).toBe(true);
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            "Sec-Fetch-Site": "none",
          },
        }),
      ),
    ).toBe(true);

    // Tailscale Serve scenario with TRUST_PROXY=true must succeed for HTTPS and reject HTTP downgrade
    process.env.TRUST_PROXY = "true";
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            "X-Forwarded-Host": "node.tailnet.ts.net",
            "X-Forwarded-Proto": "https",
            Origin: "https://node.tailnet.ts.net",
          },
        }),
      ),
    ).toBe(true);
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            "X-Forwarded-Host": "evil.example, node.tailnet.ts.net",
            "X-Forwarded-Proto": "https",
            Origin: "https://evil.example",
          },
        }),
      ),
    ).toBe(false);
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          method: "POST",
          headers: {
            Host: "127.0.0.1:3847",
            "X-Forwarded-Host": "node.tailnet.ts.net",
            "X-Forwarded-Proto": "https",
            Origin: "http://node.tailnet.ts.net",
          },
        }),
      ),
    ).toBe(false);
  });

  it("uses rightmost X-Forwarded-For and prefers X-Real-IP when TRUST_PROXY=true (H-06)", () => {
    delete process.env.TRUST_PROXY;
    expect(
      getClientIp(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          headers: {
            "x-real-ip": "100.64.0.99",
            "x-forwarded-for": "198.51.100.1, 100.64.0.50",
          },
        }),
      ),
    ).toBe("127.0.0.1");

    process.env.TRUST_PROXY = "true";
    expect(
      getClientIp(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          headers: { "x-forwarded-for": "198.51.100.1, 100.64.0.50" },
        }),
      ),
    ).toBe("100.64.0.50");
    expect(
      getClientIp(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          headers: {
            "x-real-ip": "100.64.0.99",
            "x-forwarded-for": "198.51.100.1, 100.64.0.50",
          },
        }),
      ),
    ).toBe("100.64.0.99");

    // Rotating the attacker-controlled leftmost IP must still hit the 10-attempt per-IP cap
    // without exhausting the global bucket or locking out a different legitimate IP.
    resetLoginRateLimit();
    const now = 1_760_000_000_000;
    for (let i = 0; i < 10; i += 1) {
      const res = checkLoginRateLimit(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          headers: { "x-forwarded-for": `198.51.100.${i + 1}, 100.64.0.50` },
        }),
        now + i,
      );
      expect(res.allowed).toBe(true);
    }
    for (let i = 10; i < 26; i += 1) {
      const blocked = checkLoginRateLimit(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          headers: { "x-forwarded-for": `198.51.100.${i + 1}, 100.64.0.50` },
        }),
        now + i,
      );
      expect(blocked.allowed).toBe(false);
    }

    const legitimate = checkLoginRateLimit(
      new Request("http://127.0.0.1:3847/api/auth/login", {
        headers: { "x-forwarded-for": "100.64.0.1" },
      }),
      now + 30,
    );
    expect(legitimate.allowed).toBe(true);
  });

  it("gates X-Forwarded-Proto trust on TRUST_PROXY=true (M-01)", () => {
    // Unset and false must ignore X-Forwarded-Proto
    delete process.env.TRUST_PROXY;
    expect(
      requestIsHttps(
        new Request("http://127.0.0.1:3847/api/auth/bootstrap", {
          headers: { "x-forwarded-proto": "https" },
        }),
      ),
    ).toBe(false);
    expect(requestIsHttps(new Request("https://127.0.0.1:3847/api/auth/bootstrap"))).toBe(
      true,
    );

    process.env.TRUST_PROXY = "false";
    expect(
      requestIsHttps(
        new Request("http://127.0.0.1:3847/api/auth/bootstrap", {
          headers: { "x-forwarded-proto": "https" },
        }),
      ),
    ).toBe(false);

    // TRUST_PROXY=true honors rightmost X-Forwarded-Proto
    process.env.TRUST_PROXY = "true";
    expect(
      requestIsHttps(
        new Request("http://127.0.0.1:3847/api/auth/bootstrap", {
          headers: { "x-forwarded-proto": "https" },
        }),
      ),
    ).toBe(true);
    expect(
      requestIsHttps(
        new Request("http://127.0.0.1:3847/api/auth/bootstrap", {
          headers: { "x-forwarded-proto": "http, https" },
        }),
      ),
    ).toBe(true);
    expect(
      requestIsHttps(
        new Request("http://127.0.0.1:3847/api/auth/bootstrap", {
          headers: { "x-forwarded-proto": "https, http" },
        }),
      ),
    ).toBe(false);
  });
});
