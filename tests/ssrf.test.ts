import { describe, expect, it, vi } from "vitest";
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
  it("allows auto, off, loopback:11434, Tailscale IPs:11434, and *.ts.net hosts", () => {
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
  });

  it("rejects metadata, non-11434 localhost ports, RFC1918 LAN IPs, and arbitrary hosts", () => {
    const rejected = [
      "http://169.254.169.254/latest/meta-data",
      "http://169.254.169.254:11434",
      "http://127.0.0.1:19999",
      "http://192.168.1.10:11434",
      "http://10.0.0.5:11434",
      "https://evil.example",
      "http://user:pass@127.0.0.1:11434",
      "http://127.0.0.1:11434/api/tags",
      "http://127.0.0.1:11434?x=1",
      "http://gpu-box.tailnet.ts.net",
    ];
    for (const url of rejected) {
      const result = validateOllamaUrl(url);
      expect(result.ok, `Expected ${url} to be rejected`).toBe(false);
    }
  });
});
