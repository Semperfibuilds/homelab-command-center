import { describe, expect, it } from "vitest";
import { isPrivateOrSpecialIp, validateOutboundUrl } from "@/lib/ssrf";

describe("SSRF guard for outbound webhooks and Web Push endpoints", () => {
  it("detects private, loopback, link-local, CGNAT, and IPv4-mapped IPv6 addresses", () => {
    expect(isPrivateOrSpecialIp("127.0.0.1")).toBe(true);
    expect(isPrivateOrSpecialIp("10.0.0.1")).toBe(true);
    expect(isPrivateOrSpecialIp("172.16.4.2")).toBe(true);
    expect(isPrivateOrSpecialIp("192.168.1.1")).toBe(true);
    expect(isPrivateOrSpecialIp("169.254.169.254")).toBe(true);
    expect(isPrivateOrSpecialIp("100.64.0.1")).toBe(true);
    expect(isPrivateOrSpecialIp("::1")).toBe(true);
    expect(isPrivateOrSpecialIp("::ffff:127.0.0.1")).toBe(true);
    expect(isPrivateOrSpecialIp("::ffff:169.254.169.254")).toBe(true);
    expect(isPrivateOrSpecialIp("fc00::1")).toBe(true);
    expect(isPrivateOrSpecialIp("fe80::1")).toBe(true);
    expect(isPrivateOrSpecialIp("8.8.8.8")).toBe(false);
    expect(isPrivateOrSpecialIp("1.1.1.1")).toBe(false);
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
