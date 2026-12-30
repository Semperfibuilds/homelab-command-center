import { createHmac } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as botsStateGet } from "@/app/api/bots/state/route";
import { GET as networkStateGet } from "@/app/api/network/state/route";
import { POST as networkPingPost } from "@/app/api/network/ping/route";
import { GET as setupGet, POST as setupPost } from "@/app/api/setup/route";
import { POST as bootstrapPost } from "@/app/api/auth/bootstrap/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import {
  checkLoginRateLimit,
  createSessionToken,
  getAuthState,
  getClientIp,
  isAuthenticatedRequest,
  isFunnelRequest,
  isSameOriginRequest,
  requestIsHttps,
  resetLoginRateLimit,
  revokeAllDashboardSessions,
  rotateIngestToken,
  SESSION_COOKIE,
  sessionCookieOptions,
  verifyIngestRequest,
  verifyPassphrase,
  verifySessionToken,
} from "@/lib/auth";
import {
  enrollTotp,
  computeTotpCode,
  TERMINAL_COOKIE,
  validateTerminalSession,
  verifyTerminalTotp,
} from "@/lib/terminal-auth";
import { proxy } from "@/proxy";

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

    // Scheme downgrade must be rejected; HTTPS origin on the exact same Host is allowed when expectedProto is http:.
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
    ).toBe(true);

    // Tailscale Serve without TRUST_PROXY=true: accept https Origin/Referer matching Host while requestIsHttps stays false.
    delete process.env.TRUST_PROXY;
    const serveNoTrustReq = new Request("http://127.0.0.1:3847/api/setup", {
      method: "POST",
      headers: {
        Host: "node.tailnet.ts.net",
        "X-Forwarded-Proto": "https",
        Origin: "https://node.tailnet.ts.net",
      },
    });
    expect(isSameOriginRequest(serveNoTrustReq)).toBe(true);
    expect(requestIsHttps(serveNoTrustReq)).toBe(false);
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "node.tailnet.ts.net",
            "X-Forwarded-Proto": "https",
            Referer: "https://node.tailnet.ts.net/setup",
          },
        }),
      ),
    ).toBe(true);
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "node.tailnet.ts.net",
            "X-Forwarded-Proto": "https",
            Origin: "https://evil.example",
          },
        }),
      ),
    ).toBe(false);
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/setup", {
          method: "POST",
          headers: {
            Host: "node.tailnet.ts.net",
            "X-Forwarded-Proto": "https",
            Referer: "https://evil.example/setup",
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
    expect(
      isSameOriginRequest(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          method: "POST",
          headers: {
            Host: "node.tailnet.ts.net",
            "X-Forwarded-Proto": "https",
            Origin: "http://node.tailnet.ts.net",
          },
        }),
      ),
    ).toBe(false);
  });

  it("uses rightmost X-Forwarded-For and ignores X-Real-IP when TRUST_PROXY=true (H-06)", () => {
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
    ).toBe("100.64.0.50");
    expect(
      getClientIp(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          headers: { "x-real-ip": "100.64.0.99" },
        }),
      ),
    ).toBe("127.0.0.1");

    // Rotating spoofed X-Real-IP and leftmost X-Forwarded-For must still hit the 10-attempt
    // per-IP cap without bypassing it or locking out a different legitimate IP.
    resetLoginRateLimit();
    const now = 1_760_000_000_000;
    for (let i = 0; i < 10; i += 1) {
      const res = checkLoginRateLimit(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          headers: {
            "x-real-ip": `192.0.2.${i + 1}`,
            "x-forwarded-for": `198.51.100.${i + 1}, 100.64.0.50`,
          },
        }),
        now + i,
      );
      expect(res.allowed).toBe(true);
    }
    for (let i = 10; i < 26; i += 1) {
      const blocked = checkLoginRateLimit(
        new Request("http://127.0.0.1:3847/api/auth/login", {
          headers: {
            "x-real-ip": `192.0.2.${i + 1}`,
            "x-forwarded-for": `198.51.100.${i + 1}, 100.64.0.50`,
          },
        }),
        now + i,
      );
      expect(blocked.allowed).toBe(false);
    }

    const legitimate = checkLoginRateLimit(
      new Request("http://127.0.0.1:3847/api/auth/login", {
        headers: {
          "x-real-ip": "100.64.0.50",
          "x-forwarded-for": "100.64.0.1",
        },
      }),
      now + 30,
    );
    expect(legitimate.allowed).toBe(true);
  });

  it("gates X-Forwarded-Proto trust on TRUST_PROXY=true (M-01)", () => {
    const env = process.env as Record<string, string | undefined>;
    const originalNodeEnv = env.NODE_ENV;
    const originalTrustProxy = env.TRUST_PROXY;

    try {
      // Unset and false must ignore X-Forwarded-Proto
      delete env.TRUST_PROXY;
      expect(
        requestIsHttps(
          new Request("http://127.0.0.1:3847/api/auth/bootstrap", {
            headers: { "x-forwarded-proto": "https" },
          }),
        ),
      ).toBe(false);
      // Genuine https request.url without X-Forwarded-Proto still counts as HTTPS
      expect(requestIsHttps(new Request("https://127.0.0.1:3847/api/auth/bootstrap"))).toBe(
        true,
      );

      // Simulate Next.js standalone rewriting request.url to https:// from untrusted X-Forwarded-Proto
      const spoofedStandaloneNoOrigin = new Request("https://127.0.0.1:3847/api/auth/login", {
        method: "POST",
        headers: {
          Host: "127.0.0.1:3847",
          "X-Forwarded-Proto": "https",
        },
      });
      expect(requestIsHttps(spoofedStandaloneNoOrigin)).toBe(false);

      env.TRUST_PROXY = "false";
      expect(
        requestIsHttps(
          new Request("http://127.0.0.1:3847/api/auth/bootstrap", {
            headers: { "x-forwarded-proto": "https" },
          }),
        ),
      ).toBe(false);
      expect(requestIsHttps(spoofedStandaloneNoOrigin)).toBe(false);

      // In production with TRUST_PROXY=false, Secure cookie flag must stay false for spoofed HTTP
      env.NODE_ENV = "production";
      expect(sessionCookieOptions(spoofedStandaloneNoOrigin).secure).toBe(false);
      expect(
        sessionCookieOptions(
          new Request("https://127.0.0.1:3847/api/auth/login", {
            method: "POST",
            headers: {
              Host: "127.0.0.1:3847",
              "X-Forwarded-Proto": "https",
              Origin: "http://127.0.0.1:3847",
            },
          }),
        ).secure,
      ).toBe(false);

      // Tailscale Serve with TRUST_PROXY=false: https Origin/Referer on same Host keeps cookie Secure
      expect(
        sessionCookieOptions(
          new Request("https://node.example.ts.net/api/auth/login", {
            method: "POST",
            headers: {
              Host: "NODE.example.ts.net",
              "X-Forwarded-Proto": "https",
              Origin: "https://node.example.ts.net",
            },
          }),
        ).secure,
      ).toBe(true);
      expect(
        sessionCookieOptions(
          new Request("https://node.example.ts.net/api/auth/login", {
            method: "POST",
            headers: {
              Host: "node.example.ts.net",
              "X-Forwarded-Proto": "https",
              Referer: "https://node.example.ts.net/login",
            },
          }),
        ).secure,
      ).toBe(true);
      // Absent Host falls back to request.url host comparison
      expect(
        sessionCookieOptions(
          new Request("https://127.0.0.1:3847/api/auth/login", {
            method: "POST",
            headers: {
              "X-Forwarded-Proto": "https",
              Origin: "https://127.0.0.1:3847",
            },
          }),
        ).secure,
      ).toBe(true);

      // https Origin on a different host (even with spoofed X-Forwarded-Host) must NOT set Secure
      expect(
        sessionCookieOptions(
          new Request("https://127.0.0.1:3847/api/auth/login", {
            method: "POST",
            headers: {
              Host: "127.0.0.1:3847",
              "X-Forwarded-Proto": "https",
              "X-Forwarded-Host": "evil.example",
              Origin: "https://evil.example",
            },
          }),
        ).secure,
      ).toBe(false);

      // CSRF combinations for standalone URL rewrite (TRUST_PROXY=false)
      expect(
        isSameOriginRequest(
          new Request("https://127.0.0.1:3847/api/setup", {
            method: "POST",
            headers: {
              Host: "127.0.0.1:3847",
              "X-Forwarded-Proto": "https",
              Origin: "http://127.0.0.1:3847",
            },
          }),
        ),
      ).toBe(true);
      expect(
        isSameOriginRequest(
          new Request("https://node.example.ts.net/api/setup", {
            method: "POST",
            headers: {
              Host: "node.example.ts.net",
              "X-Forwarded-Proto": "https",
              Origin: "https://node.example.ts.net",
            },
          }),
        ),
      ).toBe(true);
      expect(
        isSameOriginRequest(
          new Request("https://127.0.0.1:3847/api/setup", {
            method: "POST",
            headers: {
              Host: "127.0.0.1:3847",
              "X-Forwarded-Proto": "https",
              Origin: "https://evil.example",
            },
          }),
        ),
      ).toBe(false);

      // TRUST_PROXY=true honors rightmost X-Forwarded-Proto and preserves CSRF/cookie behavior
      env.TRUST_PROXY = "true";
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
      expect(
        sessionCookieOptions(
          new Request("http://127.0.0.1:3847/api/auth/login", {
            method: "POST",
            headers: { "x-forwarded-proto": "https" },
          }),
        ).secure,
      ).toBe(true);
      expect(
        sessionCookieOptions(
          new Request("http://127.0.0.1:3847/api/auth/login", {
            method: "POST",
            headers: {
              Host: "node.example.ts.net",
              "x-forwarded-proto": "http",
              Origin: "https://node.example.ts.net",
            },
          }),
        ).secure,
      ).toBe(false);
      expect(
        isSameOriginRequest(
          new Request("http://127.0.0.1:3847/api/setup", {
            method: "POST",
            headers: {
              Host: "127.0.0.1:3847",
              "X-Forwarded-Proto": "https",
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
              "X-Forwarded-Host": "node.example.ts.net",
              "X-Forwarded-Proto": "https",
              Origin: "https://node.example.ts.net",
            },
          }),
        ),
      ).toBe(true);
    } finally {
      if (originalNodeEnv === undefined) {
        delete env.NODE_ENV;
      } else {
        env.NODE_ENV = originalNodeEnv;
      }
      if (originalTrustProxy === undefined) {
        delete env.TRUST_PROXY;
      } else {
        env.TRUST_PROXY = originalTrustProxy;
      }
    }
  });

  it("revokes dashboard and terminal sessions via sessionEpoch and logout (M-02)", async () => {
    const boot = await bootstrapPost(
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
    expect(boot.status).toBe(200);
    const cookiePair = (boot.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    const authBefore = getAuthState();
    const token = createSessionToken(authBefore.sessionSecret);

    expect(verifySessionToken(token, authBefore.sessionSecret)).toBe(true);

    // Direct revocation invalidates prior tokens immediately
    revokeAllDashboardSessions();
    const authAfter = getAuthState();
    expect(authAfter.sessionEpoch).toBeGreaterThan(authBefore.sessionEpoch);
    expect(verifySessionToken(token, authAfter.sessionSecret)).toBe(false);
    const replayed = await setupGet(
      new Request("http://127.0.0.1:3847/api/setup", {
        headers: { Cookie: cookiePair },
      }),
    );
    expect(replayed.status).toBe(401);

    // Missing epoch token is rejected once sessionEpoch > 1
    const legacyPayload = Buffer.from(
      JSON.stringify({ v: 1, iat: Date.now(), exp: Date.now() + 60_000 }),
      "utf8",
    ).toString("base64url");
    const legacySig = createHmac("sha256", authAfter.sessionSecret)
      .update(legacyPayload)
      .digest("base64url");
    const legacyToken = `${legacyPayload}.${legacySig}`;
    expect(verifySessionToken(legacyToken, authAfter.sessionSecret, Date.now(), 1)).toBe(true);
    expect(verifySessionToken(legacyToken, authAfter.sessionSecret)).toBe(false);

    // Logout revokes both hcc_session and hcc_term_sess and clears both cookies
    const loginRes = await loginPost(
      new Request("http://127.0.0.1:3847/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ passphrase: "aurora-secure-passphrase-2026" }),
      }),
    );
    const freshCookie = (loginRes.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

    const { secret } = enrollTotp("owner@tailnet.ts.net");
    const nowMs = Date.now();
    const code = computeTotpCode(secret, Math.floor(nowMs / 1000 / 30));
    const unlock = verifyTerminalTotp(code, nowMs);
    expect(unlock.ok).toBe(true);
    const termToken = unlock.ok ? unlock.sessionToken : "";
    expect(validateTerminalSession(termToken, nowMs)).toBe(true);

    const logoutRes = await logoutPost(
      new Request("http://127.0.0.1:3847/api/auth/logout", {
        method: "POST",
        headers: {
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
          Cookie: `${freshCookie}; ${TERMINAL_COOKIE}=${termToken}`,
        },
      }),
    );
    expect(logoutRes.status).toBe(200);
    const setCookies = logoutRes.headers.getSetCookie().join("\n");
    expect(setCookies).toContain(`${SESSION_COOKIE}=`);
    expect(setCookies).toContain(`${TERMINAL_COOKIE}=`);
    expect(validateTerminalSession(termToken, nowMs)).toBe(false);

    const afterLogoutSetup = await setupGet(
      new Request("http://127.0.0.1:3847/api/setup", {
        headers: { Cookie: freshCookie },
      }),
    );
    expect(afterLogoutSetup.status).toBe(401);
  });

  it("blocks Tailscale Funnel requests globally in proxy, auth helpers, and routes (M-03)", async () => {
    const boot = await bootstrapPost(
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
    const cookiePair = (boot.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    const ingestToken = getAuthState().ingestToken;

    const funnelReq = new Request("http://127.0.0.1:3847/api/setup", {
      headers: {
        Cookie: cookiePair,
        Authorization: `Bearer ${ingestToken}`,
        "Tailscale-Funnel-Request": "?1",
      },
    });
    expect(isFunnelRequest(funnelReq)).toBe(true);
    expect(isAuthenticatedRequest(funnelReq)).toBe(false);
    expect(verifyIngestRequest(funnelReq)).toBe(false);

    const setupFunnelRes = await setupGet(funnelReq);
    expect(setupFunnelRes.status).toBe(403);

    const proxyBlocked = proxy(
      new NextRequest("http://127.0.0.1:3847/api/network/state", {
        headers: { "Tailscale-Funnel-Request": "?1" },
      }),
    );
    expect(proxyBlocked.status).toBe(403);

    const proxyAllowed = proxy(
      new NextRequest("http://127.0.0.1:3847/api/network/state"),
    );
    expect(proxyAllowed.status).not.toBe(403);
  });

  it("moves ingest token reveal from GET query param to same-origin POST (M-06)", async () => {
    const boot = await bootstrapPost(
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
    const cookiePair = (boot.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    const expectedToken = getAuthState().ingestToken;

    const getRes = await setupGet(
      new Request("http://127.0.0.1:3847/api/setup?revealToken=1", {
        headers: { Cookie: cookiePair },
      }),
    );
    expect(getRes.status).toBe(200);
    const getData = (await getRes.json()) as { auth: { ingestToken?: string } };
    expect(getData.auth.ingestToken).toBeUndefined();

    const crossOriginReveal = await setupPost(
      new Request("http://127.0.0.1:3847/api/setup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "https://evil.example",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ action: "reveal_ingest_token" }),
      }),
    );
    expect(crossOriginReveal.status).toBe(403);

    const postRes = await setupPost(
      new Request("http://127.0.0.1:3847/api/setup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ action: "reveal_ingest_token" }),
      }),
    );
    expect(postRes.status).toBe(200);
    const postData = (await postRes.json()) as { ok: boolean; ingestToken?: string };
    expect(postData.ok).toBe(true);
    expect(postData.ingestToken).toBe(expectedToken);
  });
});
