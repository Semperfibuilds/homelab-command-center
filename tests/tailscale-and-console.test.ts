// SPDX-License-Identifier: MIT
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as terminalGet, POST as terminalPost } from "@/app/api/terminal/route";
import { createSessionToken, getAuthState, SESSION_COOKIE } from "@/lib/auth";
import { getNetworkState } from "@/lib/network-store";
import * as tailscale from "@/lib/tailscale";
import {
  computeTotpCode,
  enrollTotp,
  TERMINAL_COOKIE,
  verifyTerminalTotp,
} from "@/lib/terminal-auth";
import type { HomelabDevice, TailscaleDetection } from "@/lib/types";

let mockDetectImpl:
  | ((
      deviceLabels?: Record<string, string>,
      tailnetOverride?: string,
    ) => Promise<{ detection: TailscaleDetection; devices: HomelabDevice[] }>)
  | null = null;

vi.mock("@/lib/tailscale", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/tailscale")>();
  return {
    ...actual,
    detectTailscaleNetwork: async (
      deviceLabels: Record<string, string> = {},
      tailnetOverride = "",
    ) => {
      if (mockDetectImpl) {
        return mockDetectImpl(deviceLabels, tailnetOverride);
      }
      return actual.detectTailscaleNetwork(deviceLabels, tailnetOverride);
    },
  };
});

const SAVED_ENV = {
  DATA_DIR: process.env.DATA_DIR,
  DEMO_MODE: process.env.DEMO_MODE,
  OLLAMA_URL: process.env.OLLAMA_URL,
  TAILSCALE_API_KEY: process.env.TAILSCALE_API_KEY,
  TAILSCALE_OAUTH_CLIENT_ID: process.env.TAILSCALE_OAUTH_CLIENT_ID,
  TAILSCALE_OAUTH_CLIENT_SECRET: process.env.TAILSCALE_OAUTH_CLIENT_SECRET,
  TAILSCALE_TAILNET: process.env.TAILSCALE_TAILNET,
  TAILSCALE_BIN: process.env.TAILSCALE_BIN,
  TAILSCALE_SOCK: process.env.TAILSCALE_SOCK,
  TERMINAL_ENABLED: process.env.TERMINAL_ENABLED,
  COMMAND_CENTER_PASSPHRASE: process.env.COMMAND_CENTER_PASSPHRASE,
  PATH: process.env.PATH,
};

function restoreEnv(): void {
  for (const [key, value] of Object.entries(SAVED_ENV)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeApiMockDevices(lastSeenIso: string, vaultLastSeenIso = lastSeenIso) {
  return {
    devices: [
      {
        id: "node-vault",
        hostname: "vault-nas",
        name: "vault-nas.aurora-lab.example.ts.net.",
        os: "linux",
        addresses: ["100.64.10.22"],
        lastSeen: vaultLastSeenIso,
        tags: ["tag:storage"],
      },
      {
        id: "node-self",
        hostname: "LAB-HOST",
        name: "lab-host.aurora-lab.example.ts.net.",
        os: "linux",
        addresses: ["100.64.10.15"],
        lastSeen: lastSeenIso,
        tags: ["tag:server"],
      },
      {
        id: "node-gpu",
        hostname: "solstice-gpu",
        name: "solstice-gpu.aurora-lab.example.ts.net.",
        os: "linux",
        addresses: ["100.64.10.18"],
        lastSeen: lastSeenIso,
        tags: ["tag:gpu"],
      },
    ],
  };
}

describe("M-12: Tailscale API/OAuth deviceLabels, self dedup, and persisted uptime buckets", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-m12-l03-"));
    process.env.DATA_DIR = tmpDir;
    process.env.DEMO_MODE = "false";
    process.env.OLLAMA_URL = "off";
    delete process.env.TAILSCALE_API_KEY;
    delete process.env.TAILSCALE_OAUTH_CLIENT_ID;
    delete process.env.TAILSCALE_OAUTH_CLIENT_SECRET;
    delete process.env.TAILSCALE_TAILNET;
    mockDetectImpl = null;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    mockDetectImpl = null;
    restoreEnv();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("applies deviceLabels by hostname, IP, ID, and DNS name and marks local host as self in API mode", async () => {
    process.env.TAILSCALE_API_KEY = "test-api-token-placeholder";
    vi.spyOn(os, "hostname").mockReturnValue("lab-host");
    vi.spyOn(os, "networkInterfaces").mockReturnValue({});
    const nowIso = new Date().toISOString();

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeJsonResponse({
        devices: [
          ...makeApiMockDevices(nowIso).devices,
          {
            id: "node-edge",
            hostname: "edge-box",
            name: "edge-box.aurora-lab.example.ts.net.",
            os: "linux",
            addresses: ["100.64.10.29"],
            lastSeen: nowIso,
          },
        ],
      }),
    );

    const result = await tailscale.queryTailscaleApi("aurora-lab.example.ts.net", {
      "lab-host": "Primary Lab Host",
      "100.64.10.22": "Vault Storage NAS",
      "node-gpu": "Local GPU Worker",
      "edge-box.aurora-lab.example.ts.net": "Edge DNS Node",
    });

    expect(result).not.toBeNull();
    expect(result?.method).toBe("api");
    expect(result?.devices).toHaveLength(4);

    // Self device matched case-insensitively and moved to index 0
    const first = result!.devices[0]!;
    expect(first.hostname).toBe("LAB-HOST");
    expect(first.isSelf).toBe(true);
    expect(first.connection).toBe("self");
    expect(first.online).toBe(true);
    expect(first.tags).toContain("self");
    expect(first.subtitle).toBe("Primary Lab Host");

    const vault = result!.devices.find((d) => d.hostname === "vault-nas");
    const gpu = result!.devices.find((d) => d.hostname === "solstice-gpu");
    const edge = result!.devices.find((d) => d.hostname === "edge-box");
    expect(vault?.subtitle).toBe("Vault Storage NAS");
    expect(gpu?.subtitle).toBe("Local GPU Worker");
    expect(edge?.subtitle).toBe("Edge DNS Node");
    expect(result!.devices.filter((d) => d.isSelf)).toHaveLength(1);
  });

  it("supports OAuth mode, applies deviceLabels, and matches local host by interface IP", async () => {
    process.env.TAILSCALE_OAUTH_CLIENT_ID = "test-oauth-client-id";
    process.env.TAILSCALE_OAUTH_CLIENT_SECRET = "test-oauth-secret-placeholder";
    vi.spyOn(os, "hostname").mockReturnValue("container-id-abcd");
    vi.spyOn(os, "networkInterfaces").mockReturnValue({
      tailscale0: [
        {
          address: "100.64.10.30",
          netmask: "255.255.255.255",
          family: "IPv4",
          mac: "00:00:00:00:00:00",
          internal: false,
          cidr: "100.64.10.30/32",
        },
      ],
    });
    const nowIso = new Date().toISOString();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/oauth/token")) {
        return makeJsonResponse({ access_token: "test-oauth-bearer-placeholder" });
      }
      return makeJsonResponse({
        devices: [
          {
            id: "node-other",
            hostname: "peer-one",
            name: "peer-one.aurora-lab.example.ts.net.",
            os: "linux",
            addresses: ["100.64.10.21"],
            lastSeen: nowIso,
          },
          {
            id: "node-local-ip",
            hostname: "renamed-host",
            name: "renamed-host.aurora-lab.example.ts.net.",
            os: "linux",
            addresses: ["100.64.10.30"],
            lastSeen: nowIso,
          },
        ],
      });
    });

    const result = await tailscale.queryTailscaleApi("aurora-lab.example.ts.net", {
      "renamed-host": "OAuth Self Node",
      "peer-one": "OAuth Peer Node",
    });

    expect(result).not.toBeNull();
    expect(result?.method).toBe("oauth");
    expect(result?.devices[0]?.hostname).toBe("renamed-host");
    expect(result?.devices[0]?.isSelf).toBe(true);
    expect(result?.devices[0]?.subtitle).toBe("OAuth Self Node");
    expect(result?.devices[1]?.isSelf).toBe(false);
    expect(result?.devices[1]?.subtitle).toBe("OAuth Peer Node");
  });

  it("deduplicates local host and persists rolling 24h uptime buckets across live polls", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    process.env.TAILSCALE_API_KEY = "test-api-token-placeholder";
    vi.spyOn(os, "hostname").mockReturnValue("lab-host");
    vi.spyOn(os, "networkInterfaces").mockReturnValue({});

    fs.writeFileSync(
      path.join(tmpDir, "config.json"),
      JSON.stringify({
        demoMode: false,
        ollamaUrl: "off",
        lanDevices: [],
        deviceLabels: {
          "lab-host": "Primary Lab Host",
          "100.64.10.22": "Storage Node",
        },
        tailscaleTailnet: "aurora-lab.example.ts.net",
      }),
      "utf8",
    );

    mockDetectImpl = async (deviceLabels, tailnetOverride) => {
      const api = await tailscale.queryTailscaleApi(tailnetOverride || "", deviceLabels || {});
      if (!api) {
        throw new Error("Expected API devices from mocked fetch");
      }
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
          detail: `Connected via Tailscale ${api.method}`,
        },
        devices: api.devices,
      };
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch");

    // Poll 1: 10:15 UTC - all online
    vi.setSystemTime(new Date("2026-12-30T10:15:00.000Z"));
    fetchSpy.mockResolvedValueOnce(
      makeJsonResponse(makeApiMockDevices("2026-12-30T10:14:00.000Z")),
    );
    const state1 = await getNetworkState();
    expect(state1.devices.find((d) => d.id === "local-host")).toBeUndefined();
    const self1 = state1.devices.find((d) => d.isSelf);
    expect(self1?.hostname).toBe("LAB-HOST");
    expect(self1?.subtitle).toBe("Primary Lab Host");
    expect(typeof self1?.ramPct).toBe("number");
    expect(state1.devices.find((d) => d.id === "vault-nas")?.subtitle).toBe("Storage Node");

    const vaultTimeline1 = state1.uptime.find((u) => u.deviceId === "vault-nas")!;
    expect(vaultTimeline1.buckets).toHaveLength(24);
    expect(vaultTimeline1.buckets.filter((b) => !b.gap)).toHaveLength(1);
    expect(vaultTimeline1.uptimePct).toBe(100);

    // Poll 2: 10:45 UTC (same hour) - vault-nas offline
    vi.setSystemTime(new Date("2026-12-30T10:45:00.000Z"));
    fetchSpy.mockResolvedValueOnce(
      makeJsonResponse(
        makeApiMockDevices("2026-12-30T10:44:00.000Z", "2026-12-30T10:20:00.000Z"),
      ),
    );
    const state2 = await getNetworkState();
    const vaultTimeline2 = state2.uptime.find((u) => u.deviceId === "vault-nas")!;
    const h10Bucket = vaultTimeline2.buckets.find((b) => b.hour === "2026-12-30T10:00Z");
    expect(h10Bucket).toEqual({
      hour: "2026-12-30T10:00Z",
      online: 1,
      total: 2,
      gap: false,
    });
    expect(vaultTimeline2.uptimePct).toBe(50);

    // Poll 3: 11:10 UTC (next hour) - vault-nas online again
    vi.setSystemTime(new Date("2026-12-30T11:10:00.000Z"));
    fetchSpy.mockResolvedValueOnce(
      makeJsonResponse(makeApiMockDevices("2026-12-30T11:09:00.000Z")),
    );
    const state3 = await getNetworkState();
    const vaultTimeline3 = state3.uptime.find((u) => u.deviceId === "vault-nas")!;
    expect(vaultTimeline3.buckets).toHaveLength(24);
    expect(vaultTimeline3.buckets.filter((b) => !b.gap)).toEqual([
      { hour: "2026-12-30T10:00Z", online: 1, total: 2, gap: false },
      { hour: "2026-12-30T11:00Z", online: 1, total: 1, gap: false },
    ]);
    expect(vaultTimeline3.uptimePct).toBe(66.7);

    // Inject a stale >24h bucket on disk and verify pruning on next poll
    const auxFile = path.join(tmpDir, "network-aux.json");
    const savedAux = JSON.parse(fs.readFileSync(auxFile, "utf8")) as {
      uptimeHistory: Record<string, { hourKey: string; online: number; total: number }[]>;
    };
    savedAux.uptimeHistory["vault-nas"]!.unshift({
      hourKey: "2026-12-29T04:00Z",
      online: 1,
      total: 1,
    });
    fs.writeFileSync(auxFile, JSON.stringify(savedAux, null, 2), "utf8");

    vi.setSystemTime(new Date("2026-12-30T11:20:00.000Z"));
    fetchSpy.mockResolvedValueOnce(
      makeJsonResponse(makeApiMockDevices("2026-12-30T11:19:00.000Z")),
    );
    await getNetworkState();

    const prunedAux = JSON.parse(fs.readFileSync(auxFile, "utf8")) as {
      uptimeHistory: Record<string, { hourKey: string; online: number; total: number }[]>;
    };
    const keys = prunedAux.uptimeHistory["vault-nas"]!.map((b) => b.hourKey);
    expect(keys).not.toContain("2026-12-29T04:00Z");
    expect(keys).toEqual(["2026-12-30T10:00Z", "2026-12-30T11:00Z"]);
  });
});

describe("L-03: Cross-platform and Docker-safe host console commands", () => {
  let tmpDir: string;
  let cookieHeader: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-l03-"));
    process.env.DATA_DIR = tmpDir;
    process.env.TERMINAL_ENABLED = "true";
    process.env.COMMAND_CENTER_PASSPHRASE = "test-passphrase-value-123";
    process.env.TAILSCALE_BIN = "/nonexistent/tailscale";
    process.env.PATH = "";
    delete process.env.TAILSCALE_API_KEY;
    delete process.env.TAILSCALE_OAUTH_CLIENT_ID;
    delete process.env.TAILSCALE_OAUTH_CLIENT_SECRET;
    delete process.env.TAILSCALE_SOCK;
    mockDetectImpl = null;

    const auth = getAuthState();
    const dashToken = createSessionToken(auth.sessionSecret, Date.now(), auth.sessionEpoch);
    const enrolled = enrollTotp("owner@example.ts.net");
    const step = Math.floor(Date.now() / 1000 / 30);
    const code = computeTotpCode(enrolled.secret, step);
    const unlock = verifyTerminalTotp(code);
    if (!unlock.ok) {
      throw new Error(`Failed to unlock test terminal session: ${unlock.error}`);
    }
    cookieHeader = `${SESSION_COOKIE}=${dashToken}; ${TERMINAL_COOKIE}=${unlock.sessionToken}`;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    mockDetectImpl = null;
    restoreEnv();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function stubMissingTailscaleFs(): void {
    const origAccessSync = fs.accessSync;
    const origExistsSync = fs.existsSync;
    vi.spyOn(fs, "accessSync").mockImplementation((target, mode) => {
      if (String(target).toLowerCase().includes("tailscale")) {
        throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
      }
      return origAccessSync(target, mode);
    });
    vi.spyOn(fs, "existsSync").mockImplementation((target) => {
      if (String(target).toLowerCase().includes("tailscale")) {
        return false;
      }
      return origExistsSync(target);
    });
  }

  function makeExecRequest(command: string): Request {
    return new Request("http://127.0.0.1:3847/api/terminal", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Host: "127.0.0.1:3847",
        Origin: "http://127.0.0.1:3847",
        Cookie: cookieHeader,
      },
      body: JSON.stringify({ action: "exec", command }),
    });
  }

  it("reports built-in system diagnostics as available and tailscale CLI commands as unavailable when binary is missing", async () => {
    stubMissingTailscaleFs();

    const res = await terminalGet(
      new Request("http://127.0.0.1:3847/api/terminal", {
        headers: { Host: "127.0.0.1:3847", Cookie: cookieHeader },
      }),
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      commands: { id: string; label: string; available: boolean }[];
    };
    const byId = new Map(data.commands.map((c) => [c.id, c]));

    expect(byId.get("uptime")?.available).toBe(true);
    expect(byId.get("hostname")?.available).toBe(true);
    expect(byId.get("uname")?.available).toBe(true);
    expect(byId.get("disk")?.available).toBe(true);
    expect(byId.get("memory")?.available).toBe(true);
    expect(byId.get("tailscale_status")?.available).toBe(false);
    expect(byId.get("tailscale_serve")?.available).toBe(false);
  });

  it("executes uptime, hostname, uname, memory, and disk via Node built-ins without external binaries", async () => {
    stubMissingTailscaleFs();

    const uptimeRes = await (await terminalPost(makeExecRequest("uptime"))).json();
    expect(uptimeRes.ok).toBe(true);
    expect(uptimeRes.output).toContain("Uptime:");
    expect(uptimeRes.output).toContain(os.hostname());

    const hostRes = await (await terminalPost(makeExecRequest("hostname"))).json();
    expect(hostRes.ok).toBe(true);
    expect(hostRes.output).toBe(os.hostname());

    const unameRes = await (await terminalPost(makeExecRequest("uname"))).json();
    expect(unameRes.ok).toBe(true);
    expect(unameRes.output).toContain(process.arch);
    expect(unameRes.output).toContain(process.platform);

    const memRes = await (await terminalPost(makeExecRequest("memory"))).json();
    expect(memRes.ok).toBe(true);
    expect(memRes.output).toContain("Total:");
    expect(memRes.output).toContain("Used:");
    expect(memRes.output).toContain("Free:");

    const diskRes = await (await terminalPost(makeExecRequest("disk"))).json();
    expect(diskRes.ok).toBe(true);
    expect(diskRes.output).toMatch(/Disk usage for|Filesystem stats unavailable/);
  });

  it("falls back gracefully for tailscale_status and tailscale_serve when tailscale CLI is missing", async () => {
    stubMissingTailscaleFs();
    mockDetectImpl = async () => ({
      detection: {
        connected: false,
        method: "none",
        tailnet: "",
        selfHost: os.hostname(),
        serveActive: false,
        serveUrl: null,
        funnelActive: false,
        peerCount: 0,
        detail: "Tailscale CLI/socket not detected on this machine.",
      },
      devices: [],
    });

    const statusRes = await (await terminalPost(makeExecRequest("tailscale_status"))).json();
    expect(statusRes.ok).toBe(true);
    expect(statusRes.output).not.toContain("ENOENT");
    expect(statusRes.output.toLowerCase()).toContain("not installed");

    const serveRes = await (await terminalPost(makeExecRequest("tailscale_serve"))).json();
    expect(serveRes.ok).toBe(true);
    expect(serveRes.output).not.toContain("ENOENT");
    expect(serveRes.output.toLowerCase()).toContain("not installed");

    // When API/socket fallback IS connected, tailscale_status surfaces it cleanly
    process.env.TAILSCALE_API_KEY = "test-api-token-placeholder";
    mockDetectImpl = async () => ({
      detection: {
        connected: true,
        method: "api",
        tailnet: "aurora-lab.example.ts.net",
        selfHost: "lab-host",
        serveActive: false,
        serveUrl: null,
        funnelActive: false,
        peerCount: 1,
        detail: "Connected via Tailscale API key.",
      },
      devices: [
        {
          id: "lab-host",
          name: "lab-host",
          hostname: "lab-host",
          subtitle: "Primary Lab Host",
          ip: "100.64.10.15",
          os: "linux",
          kind: "server",
          group: "servers",
          online: true,
          isSelf: true,
          connection: "self",
          latencyMs: 0.3,
          rxBytes: 0,
          txBytes: 0,
          tags: ["self"],
          controls: ["ping"],
        },
      ],
    });

    const getRes = await (
      await terminalGet(
        new Request("http://127.0.0.1:3847/api/terminal", {
          headers: { Host: "127.0.0.1:3847", Cookie: cookieHeader },
        }),
      )
    ).json();
    const statusCmd = (getRes.commands as { id: string; available: boolean }[]).find(
      (c) => c.id === "tailscale_status",
    );
    expect(statusCmd?.available).toBe(true);

    const apiStatusRes = await (await terminalPost(makeExecRequest("tailscale_status"))).json();
    expect(apiStatusRes.ok).toBe(true);
    expect(apiStatusRes.output).toContain("via api");
    expect(apiStatusRes.output).toContain("lab-host");
    expect(apiStatusRes.output).toContain("100.64.10.15");
  });
});
