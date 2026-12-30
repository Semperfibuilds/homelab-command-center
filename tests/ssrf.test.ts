import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as bootstrapPost } from "@/app/api/auth/bootstrap/route";
import { POST as setupPost } from "@/app/api/setup/route";
import { resetLoginRateLimit } from "@/lib/auth";
import { getRuntimeConfig } from "@/lib/config-store";
import { isPrivateOrSpecialIp, validateOllamaUrl, validateOutboundUrl } from "@/lib/ssrf";

describe("SSRF guard for outbound webhooks and Web Push endpoints", () => {
  it("detects private, loopback, link-local, CGNAT, and non-canonical/transition IPv6 addresses", () => {
    expect(isPrivateOrSpecialIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrSpecialIp("10.0.0.1")).toBe(true);
    expect(isPrivateOrSpecialIp("172.16.4.2")).toBe(true);
    expect(isPrivateOrSpecialIp("192.168.1.1")).toBe(true);
    expect(isPrivateOrSpecialIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrSpecialIp("100.64.0.1")).toBe(true);
    expect(isPrivateOrSpecialIp("::1")).toBe(true);
    expect(isPrivateOrSpecialIp("0:0:0:0:0:0:0:1")).toBe(true);
    expect(isPrivateOrSpecialIp("0000:0000:0000:0000:0000:0000:0000:0001")).toBe(true);
    expect(isPrivateOrSpecialIp("::0001")).toBe(true);
    expect(isPrivateOrSpecialIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrSpecialIp("0:0:0:0:0:ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrSpecialIp("::ffff:169.254.169.254")).toBe(true);
    expect(isPrivateOrSpecialIp("::127.0.0.1")).toBe(true);
    expect(isPrivateOrSpecialIp("2002:7f00:0001::1")).toBe(true);
    expect(isPrivateOrSpecialIp("2001:0000:4136:e378:8000:63bf:3fff:fdd2")).toBe(true);
    expect(isPrivateOrSpecialIp("64:ff9b::127.0.0.1")).toBe(true);
    expect(isPrivateOrSpecialIp("64:ff9b:1::1")).toBe(true);
    expect(isPrivateOrSpecialIp("100::1")).toBe(true);
    expect(isPrivateOrSpecialIp("fc00::1")).toBe(true);
    expect(isPrivateOrSpecialIp("fe80::1")).toBe(true);
    expect(isPrivateOrSpecialIp("8.8.8.8")).toBe(false);
    expect(isPrivateOrSpecialIp("1.1.1.1")).toBe(false);
    expect(isPrivateOrSpecialIp("2606:4700:4700::1111")).toBe(false);
  });

  it("blocks non-HTTPS, localhost, internal, and Tailscale hostnames fail-closed", async () => {
    const blocked = [
      "http://example.com/hook",
      "https://localhost/hook",
      "https://127.0.0.1/hook",
      "https://169.254.169.254/latest/meta-data",
      "https://192.168.1.1/admin",
      "https://100.64.0.5/api",
      "https://node.example.ts.net/api",
      "https://printer.local/hook",
      "https://[::ffff:127.0.0.1]/hook",
    ];
    for (const url of blocked) {
      const result = await validateOutboundUrl(url);
      expect(result.ok, `Expected ${url} to be blocked`).toBe(false);
    }

    // Fail-closed when DNS fails
    const dnsFail = await validateOutboundUrl("https://hooks.example.org/test", {
      lookupFn: async () => {
        throw new Error("ENOTFOUND");
      },
    });
    expect(dnsFail.ok).toBe(false);

    // Blocks DNS rebinding to private IP
    const dnsRebind = await validateOutboundUrl("https://hooks.example.org/test", {
      lookupFn: async () => [{ address: "169.254.169.254" }],
    });
    expect(dnsRebind.ok).toBe(false);

    // Blocks non-canonical IPv4-mapped IPv6 returned by DNS
    const dnsRebindV6 = await validateOutboundUrl("https://rebind.example/hook", {
      lookupFn: async () => [{ address: "0:0:0:0:0:ffff:127.0.0.1" }],
    });
    expect(dnsRebindV6.ok).toBe(false);
  });

  it("evaluates bracketed IPv6 literals directly without invoking DNS lookup", async () => {
    const lookupFn = vi.fn(async () => [{ address: "2606:4700:4700::1111" }]);

    const loopback = await validateOutboundUrl("https://[::1]/hook", { lookupFn });
    expect(loopback.ok).toBe(false);
    expect(loopback.error).toMatch(/private, loopback, or reserved/i);
    expect(lookupFn).not.toHaveBeenCalled();

    const publicV6 = await validateOutboundUrl("https://[2606:4700:4700::1111]/hook", {
      lookupFn,
    });
    expect(publicV6.ok).toBe(true);
    expect(publicV6.resolvedIps).toEqual(["2606:4700:4700::1111"]);
    expect(lookupFn).not.toHaveBeenCalled();
  });

  it("restricts Web Push endpoints to known browser push service domains", async () => {
    const badHost = await validateOutboundUrl("https://evil.example.com/push/123", {
      requirePushAllowlist: true,
      lookupFn: async () => [{ address: "93.184.216.34" }],
    });
    expect(badHost.ok).toBe(false);

    const goodHost = await validateOutboundUrl("https://fcm.googleapis.com/fcm/send/abc", {
      requirePushAllowlist: true,
      lookupFn: async () => [{ address: "142.250.190.46" }],
    });
    expect(goodHost.ok).toBe(true);
  });
});

describe("validateOllamaUrl allowlist", () => {
  const originalOllamaUrl = process.env.OLLAMA_URL;
  const originalDataDir = process.env.DATA_DIR;
  const originalDemoMode = process.env.DEMO_MODE;
  let tmpDir: string | null = null;

  afterEach(() => {
    if (originalOllamaUrl === undefined) delete process.env.OLLAMA_URL;
    else process.env.OLLAMA_URL = originalOllamaUrl;
    if (originalDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = originalDataDir;
    if (originalDemoMode === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = originalDemoMode;
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
    resetLoginRateLimit();
  });

  it("allows auto, off, loopback:11434, host.docker.internal:11434, Tailscale IPs:11434, and *.ts.net hosts", () => {
    expect(validateOllamaUrl("")).toEqual({ ok: true, normalized: "" });
    expect(validateOllamaUrl("auto")).toEqual({ ok: true, normalized: "auto" });
    expect(validateOllamaUrl("AUTO")).toEqual({ ok: true, normalized: "auto" });
    expect(validateOllamaUrl("off")).toEqual({ ok: true, normalized: "off" });
    expect(validateOllamaUrl("http://127.0.0.1:11434")).toEqual({
      ok: true,
      normalized: "http://127.0.0.1:11434",
    });
    expect(validateOllamaUrl("http://localhost:11434")).toEqual({
      ok: true,
      normalized: "http://localhost:11434",
    });
    expect(validateOllamaUrl("http://[::1]:11434")).toEqual({
      ok: true,
      normalized: "http://[::1]:11434",
    });
    expect(validateOllamaUrl("http://host.docker.internal:11434")).toEqual({
      ok: true,
      normalized: "http://host.docker.internal:11434",
    });
    expect(validateOllamaUrl("https://host.docker.internal:11434")).toEqual({
      ok: true,
      normalized: "https://host.docker.internal:11434",
    });
    expect(validateOllamaUrl("http://100.64.0.5:11434")).toEqual({
      ok: true,
      normalized: "http://100.64.0.5:11434",
    });
    const tailscaleV6 = ["fd7a", "115c", "a1e0", "", "1"].join(":");
    expect(validateOllamaUrl(`http://[${tailscaleV6}]:11434`)).toEqual({
      ok: true,
      normalized: `http://[${tailscaleV6}]:11434`,
    });
    expect(validateOllamaUrl("https://gpu-box.tailnet.ts.net")).toEqual({
      ok: true,
      normalized: "https://gpu-box.tailnet.ts.net",
    });
    expect(validateOllamaUrl("https://gpu-box.tailnet.ts.net:11434")).toEqual({
      ok: true,
      normalized: "https://gpu-box.tailnet.ts.net:11434",
    });
    expect(validateOllamaUrl("https://gpu.tailnet.ts.net:8443/ollama")).toEqual({
      ok: true,
      normalized: "https://gpu.tailnet.ts.net:8443/ollama",
    });
    expect(validateOllamaUrl("https://gpu.tailnet.ts.net:8443/ollama/")).toEqual({
      ok: true,
      normalized: "https://gpu.tailnet.ts.net:8443/ollama",
    });
    expect(validateOllamaUrl("https://gpu.tailnet.ts.net:10000")).toEqual({
      ok: true,
      normalized: "https://gpu.tailnet.ts.net:10000",
    });
  });

  it("allows exact operator-configured OLLAMA_URL while still blocking other LAN and metadata URLs", () => {
    process.env.OLLAMA_URL = "http://192.168.1.50:11434/ollama/";
    expect(validateOllamaUrl("http://192.168.1.50:11434/ollama")).toEqual({
      ok: true,
      normalized: "http://192.168.1.50:11434/ollama",
    });
    expect(validateOllamaUrl("http://192.168.1.50:11434/ollama/")).toEqual({
      ok: true,
      normalized: "http://192.168.1.50:11434/ollama",
    });
    expect(validateOllamaUrl("http://192.168.1.51:11434/ollama").ok).toBe(false);
    expect(validateOllamaUrl("http://192.168.1.50:11434/other").ok).toBe(false);
    expect(validateOllamaUrl("http://192.168.1.50:8080/ollama").ok).toBe(false);
    expect(validateOllamaUrl("http://169.254.169.254:11434").ok).toBe(false);

    // Even if OLLAMA_URL points at link-local/metadata, it must still be rejected.
    process.env.OLLAMA_URL = "http://169.254.169.254:11434";
    expect(validateOllamaUrl("http://169.254.169.254:11434").ok).toBe(false);
    process.env.OLLAMA_URL = "http://[fe80::1]:11434";
    expect(validateOllamaUrl("http://[fe80::1]:11434").ok).toBe(false);
  });

  it("allows POST /api/setup to save demoMode when config.json has a legacy invalid ollamaUrl", async () => {
    delete process.env.OLLAMA_URL;
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-setup-ollama-"));
    process.env.DATA_DIR = tmpDir;
    process.env.DEMO_MODE = "true";

    fs.writeFileSync(
      path.join(tmpDir, "config.json"),
      JSON.stringify({
        demoMode: true,
        ollamaUrl: "http://192.168.1.50:11434",
      }),
      "utf8",
    );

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

    // Saving demoMode alone succeeds without touching legacy ollamaUrl.
    const saveDemoOnly = await setupPost(
      new Request("http://127.0.0.1:3847/api/setup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ demoMode: false }),
      }),
    );
    expect(saveDemoOnly.status).toBe(200);
    expect(getRuntimeConfig().demoMode).toBe(false);
    expect(getRuntimeConfig().ollamaUrl).toBe("http://192.168.1.50:11434");

    // Resending the unchanged legacy ollamaUrl alongside demoMode also succeeds.
    const saveWithUnchanged = await setupPost(
      new Request("http://127.0.0.1:3847/api/setup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ demoMode: true, ollamaUrl: "http://192.168.1.50:11434" }),
      }),
    );
    expect(saveWithUnchanged.status).toBe(200);
    expect(getRuntimeConfig().demoMode).toBe(true);

    // Changing to a different invalid ollamaUrl is still rejected with 400.
    const saveNewInvalid = await setupPost(
      new Request("http://127.0.0.1:3847/api/setup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookiePair,
          Origin: "http://127.0.0.1:3847",
          Host: "127.0.0.1:3847",
        },
        body: JSON.stringify({ ollamaUrl: "http://192.168.1.99:11434" }),
      }),
    );
    expect(saveNewInvalid.status).toBe(400);
  });

  it("rejects metadata, non-11434 localhost/docker ports, RFC1918 LAN IPs, traversal, and arbitrary hosts", () => {
    delete process.env.OLLAMA_URL;
    const rejected = [
      "http://169.254.169.254/latest/meta-data",
      "http://169.254.169.254:11434",
      "http://127.0.0.1:19999",
      "http://host.docker.internal:8080",
      "http://host.docker.internal:11434/ollama",
      "http://192.168.1.10:11434",
      "http://10.0.0.5:11434",
      "https://evil.example",
      "http://user:pass@127.0.0.1:11434",
      "http://127.0.0.1:11434/api/tags",
      "http://127.0.0.1:11434?x=1",
      "http://gpu-box.tailnet.ts.net",
      "http://gpu-box.tailnet.ts.net:11434/ollama",
      "https://gpu-box.tailnet.ts.net:8443/ollama/../admin",
      "https://gpu-box.tailnet.ts.net:8443/ollama/%2e%2e/admin",
    ];
    for (const url of rejected) {
      const result = validateOllamaUrl(url);
      expect(result.ok, `Expected ${url} to be rejected`).toBe(false);
    }
  });
});
