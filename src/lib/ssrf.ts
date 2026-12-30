// SPDX-License-Identifier: MIT
import dns from "node:dns/promises";
import net from "node:net";

const ALLOWED_PUSH_HOSTS = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "web.push.apple.com",
];

const ALLOWED_PUSH_SUFFIXES = [
  ".push.services.mozilla.com",
  ".notify.windows.com",
  ".push.apple.com",
];

const BLOCKED_HOST_SUFFIXES = [
  ".local",
  ".internal",
  ".localhost",
  ".ts.net",
  ".home.arpa",
  ".lan",
];

function parseIpv4Parts(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

export function isPrivateOrSpecialIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (ip.startsWith("::ffff:")) {
    const rest = ip.slice(7);
    if (net.isIPv4(rest)) {
      return isPrivateOrSpecialIp(rest);
    }
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(rest);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateOrSpecialIp(v4);
    }
    return true;
  }

  if (net.isIPv4(ip)) {
    const p = parseIpv4Parts(ip);
    if (!p) return true;
    const [a, b, c] = p;
    if (a === 0) return true; // 0.0.0.0/8 "this network"
    if (a === 10) return true; // 10.0.0.0/8 RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT & Tailscale
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
    if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol
    if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
    if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    const clean = ip.split("%")[0] ?? ip;
    if (clean === "::" || clean === "::1") return true;
    const firstHextet = clean.split(":")[0] || "0";
    const val = parseInt(firstHextet, 16);
    if (Number.isNaN(val)) return true;
    if ((val & 0xfe00) === 0xfc00) return true; // fc00::/7 Unique Local (includes Tailscale fd7a::)
    if ((val & 0xffc0) === 0xfe80) return true; // fe80::/10 Link-Local
    if ((val & 0xff00) === 0xff00) return true; // ff00::/8 Multicast
    if (clean.startsWith("2001:db8:")) return true; // Documentation prefix
    if (clean.startsWith("64:ff9b:")) return true; // NAT64 well-known prefix
    return false;
  }

  return true;
}

export interface SsrfValidationResult {
  ok: boolean;
  error?: string;
  url?: URL;
  resolvedIps?: string[];
}

export interface SsrfOptions {
  requirePushAllowlist?: boolean;
  lookupFn?: (hostname: string) => Promise<{ address: string }[]>;
}

function isAllowedPushHost(host: string): boolean {
  if (ALLOWED_PUSH_HOSTS.includes(host)) return true;
  return ALLOWED_PUSH_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
}

export async function validateOutboundUrl(
  rawUrl: string,
  options: SsrfOptions = {},
): Promise<SsrfValidationResult> {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: "URL is required and must be under 2048 characters" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Invalid URL syntax" };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Outbound targets must use https://" };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "Credentials in URL are not permitted" };
  }

  if (parsed.port && parsed.port !== "443") {
    return { ok: false, error: "Only standard HTTPS port 443 is permitted" };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) {
    return { ok: false, error: "Hostname is required" };
  }

  if (
    host === "localhost" ||
    BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    return { ok: false, error: "Local, internal, and tailnet hostnames are blocked" };
  }

  if (options.requirePushAllowlist && !isAllowedPushHost(host)) {
    return {
      ok: false,
      error: "Push endpoint host is not on the recognized browser push service allowlist",
    };
  }

  if (net.isIP(host)) {
    if (isPrivateOrSpecialIp(host)) {
      return { ok: false, error: "Target IP address is private, loopback, or reserved" };
    }
    return { ok: true, url: parsed, resolvedIps: [host] };
  }

  // Fail closed on DNS lookup failures to prevent SSRF bypasses.
  const lookup =
    options.lookupFn ??
    ((h: string) => dns.lookup(h, { all: true, verbatim: true }));

  let records: { address: string }[];
  try {
    records = await lookup(host);
  } catch {
    return { ok: false, error: "Hostname failed DNS resolution (fail-closed)" };
  }

  if (!Array.isArray(records) || records.length === 0) {
    return { ok: false, error: "Hostname resolved to no addresses" };
  }

  const resolvedIps: string[] = [];
  for (const rec of records) {
    if (!rec?.address || isPrivateOrSpecialIp(rec.address)) {
      return {
        ok: false,
        error: "Target resolves to a private, loopback, CGNAT, or reserved IP address",
      };
    }
    resolvedIps.push(rec.address);
  }

  return { ok: true, url: parsed, resolvedIps };
}
