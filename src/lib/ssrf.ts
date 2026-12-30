// SPDX-License-Identifier: MIT
import type { LookupAddress } from "node:dns";
import dns from "node:dns/promises";
import https from "node:https";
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

const TS_NET_HOST_RE = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.ts\.net$/;

function normalizeIpLiteral(raw: string): string {
  let clean = raw.trim().toLowerCase();
  if (clean.startsWith("[") && clean.endsWith("]")) {
    clean = clean.slice(1, -1);
  }
  const zoneIdx = clean.indexOf("%");
  if (zoneIdx !== -1) {
    clean = clean.slice(0, zoneIdx);
  }
  return clean;
}

function parseIpv4Parts(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

function parseIpv6ToBigInt(raw: string): bigint | null {
  const clean = normalizeIpLiteral(raw);
  if (!clean || !net.isIPv6(clean)) return null;

  const doubleColonParts = clean.split("::");
  if (doubleColonParts.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(":");
    const hextets: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.includes(".")) {
        if (i !== tokens.length - 1) return null;
        const v4 = parseIpv4Parts(tok);
        if (!v4) return null;
        hextets.push((v4[0] << 8) | v4[1]);
        hextets.push((v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(tok)) return null;
        hextets.push(parseInt(tok, 16));
      }
    }
    return hextets;
  };

  let hextets: number[];
  if (doubleColonParts.length === 2) {
    const left = parseSide(doubleColonParts[0]);
    const right = parseSide(doubleColonParts[1]);
    if (!left || !right) return null;
    const missing = 8 - left.length - right.length;
    if (missing < 1) return null;
    hextets = [...left, ...new Array<number>(missing).fill(0), ...right];
  } else {
    const full = parseSide(doubleColonParts[0]);
    if (!full || full.length !== 8) return null;
    hextets = full;
  }

  let value = 0n;
  for (const h of hextets) {
    value = (value << 16n) | BigInt(h);
  }
  return value;
}

function isTailscaleIpv4(ip: string): boolean {
  if (!net.isIPv4(ip)) return false;
  const p = parseIpv4Parts(ip);
  return Boolean(p && p[0] === 100 && p[1] >= 64 && p[1] <= 127);
}

function isTailscaleIpv6(ip: string): boolean {
  const v6 = parseIpv6ToBigInt(ip);
  return v6 !== null && (v6 >> 80n) === 0xfd7a115ca1e0n;
}

export function isPrivateOrSpecialIp(rawIp: string): boolean {
  const ip = normalizeIpLiteral(rawIp);
  if (!ip) return true;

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
    const addr = parseIpv6ToBigInt(ip);
    if (addr === null) return true;

    if (addr === 0n) return true; // ::/128 unspecified
    if (addr === 1n) return true; // ::1/128 loopback
    if ((addr >> 32n) === 0n) return true; // ::/96 deprecated IPv4-compatible (e.g. ::127.0.0.1)

    if ((addr >> 32n) === 0xffffn) {
      // ::ffff:0:0/96 IPv4-mapped IPv6
      const v4 = [
        Number((addr >> 24n) & 0xffn),
        Number((addr >> 16n) & 0xffn),
        Number((addr >> 8n) & 0xffn),
        Number(addr & 0xffn),
      ].join(".");
      return isPrivateOrSpecialIp(v4);
    }

    if ((addr >> 32n) === 0xffff0000n) return true; // ::ffff:0:0:0/96 IPv4-translated
    if ((addr >> 32n) === 0x0064ff9b0000000000000000n) return true; // 64:ff9b::/96 NAT64 well-known
    if ((addr >> 80n) === 0x0064ff9b0001n) return true; // 64:ff9b:1::/48 NAT64 local-use
    if ((addr >> 64n) === 0x0100000000000000n) return true; // 100::/64 discard-only
    if ((addr >> 96n) === 0x20010000n) return true; // 2001::/32 Teredo
    if ((addr >> 96n) === 0x20010db8n) return true; // 2001:db8::/32 documentation
    if ((addr >> 112n) === 0x2002n) return true; // 2002::/16 6to4
    if (((addr >> 112n) & 0xfe00n) === 0xfc00n) return true; // fc00::/7 Unique Local (includes Tailscale fd7a::)
    if (((addr >> 112n) & 0xffc0n) === 0xfe80n) return true; // fe80::/10 Link-Local
    if (((addr >> 112n) & 0xff00n) === 0xff00n) return true; // ff00::/8 Multicast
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

export interface OllamaUrlValidationResult {
  ok: boolean;
  normalized?: string;
  error?: string;
}

export interface PinnedHttpsRequestInit {
  method: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

function isAllowedPushHost(host: string): boolean {
  if (ALLOWED_PUSH_HOSTS.includes(host)) return true;
  return ALLOWED_PUSH_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
}

function isLinkLocalOrMetadataIp(rawHost: string): boolean {
  const ip = normalizeIpLiteral(rawHost);
  if (net.isIPv4(ip)) {
    const p = parseIpv4Parts(ip);
    return Boolean(p && p[0] === 169 && p[1] === 254);
  }
  if (net.isIPv6(ip)) {
    const addr = parseIpv6ToBigInt(ip);
    if (addr === null) return true;
    if ((addr >> 32n) === 0xffffn) {
      const v4 = [
        Number((addr >> 24n) & 0xffn),
        Number((addr >> 16n) & 0xffn),
        Number((addr >> 8n) & 0xffn),
        Number(addr & 0xffn),
      ].join(".");
      return isLinkLocalOrMetadataIp(v4);
    }
    return ((addr >> 112n) & 0xffc0n) === 0xfe80n;
  }
  return false;
}

function hasPathTraversal(pathValue: string): boolean {
  if (pathValue.includes("\\")) return true;
  for (const seg of pathValue.split("/")) {
    if (seg === "..") return true;
    try {
      const decoded = decodeURIComponent(seg);
      if (decoded === ".." || decoded.includes("/") || decoded.includes("\\")) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function normalizeOllamaPath(
  rawUrl: string,
  parsed: URL,
): { ok: true; path: string } | { ok: false; error: string } {
  const schemeEnd = rawUrl.indexOf("://");
  const pathStart = schemeEnd === -1 ? -1 : rawUrl.indexOf("/", schemeEnd + 3);
  const rawPath = pathStart === -1 ? "" : rawUrl.slice(pathStart);

  if (hasPathTraversal(rawPath) || hasPathTraversal(parsed.pathname)) {
    return { ok: false, error: "Path traversal segments are not permitted in Ollama URL" };
  }

  const normalized = parsed.pathname.replace(/\/+/g, "/").replace(/\/+$/, "");
  if (normalized === "" || normalized === "/") {
    return { ok: true, path: "" };
  }
  return { ok: true, path: normalized };
}

function getOperatorAllowedOllamaUrl(): string | null {
  const raw = process.env.OLLAMA_URL?.trim() || "";
  const lower = raw.toLowerCase();
  if (!raw || lower === "auto" || lower === "off" || raw.length > 2048) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;

  const rawHost = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!rawHost || rawHost.includes("%")) return null;

  const host = normalizeIpLiteral(rawHost);
  if (isLinkLocalOrMetadataIp(host)) return null;

  const pathCheck = normalizeOllamaPath(raw, parsed);
  if (!pathCheck.ok) return null;

  return `${parsed.origin}${pathCheck.path}`;
}

export function validateOllamaUrl(rawUrl: string): OllamaUrlValidationResult {
  const trimmed = String(rawUrl || "").trim();
  const lower = trimmed.toLowerCase();
  if (lower === "" || lower === "auto" || lower === "off") {
    return { ok: true, normalized: lower };
  }

  if (trimmed.length > 2048) {
    return { ok: false, error: "Ollama URL must be under 2048 characters" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Invalid Ollama URL syntax" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "Ollama URL must use http:// or https://" };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "Credentials in Ollama URL are not permitted" };
  }

  if (parsed.search || parsed.hash) {
    return { ok: false, error: "Query strings and fragments are not permitted in Ollama URL" };
  }

  const rawHost = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!rawHost || rawHost.includes("%")) {
    return { ok: false, error: "Invalid Ollama hostname" };
  }

  const host = normalizeIpLiteral(rawHost);
  const pathCheck = normalizeOllamaPath(trimmed, parsed);
  if (!pathCheck.ok) {
    return { ok: false, error: pathCheck.error };
  }
  const normalizedPath = pathCheck.path;
  const candidateNormalized = `${parsed.origin}${normalizedPath}`;

  // Operator-controlled server env escape hatch (never allows credentials, query/hash, or link-local/metadata).
  const operatorAllowed = getOperatorAllowedOllamaUrl();
  if (operatorAllowed && candidateNormalized === operatorAllowed) {
    return { ok: true, normalized: candidateNormalized };
  }

  const isLoopback =
    host === "localhost" ||
    host === "127.0.0.1" ||
    (net.isIPv6(host) && parseIpv6ToBigInt(host) === 1n);

  if (isLoopback) {
    if (normalizedPath) {
      return { ok: false, error: "Ollama URL must not include a path" };
    }
    if (parsed.port !== "11434") {
      return { ok: false, error: "Loopback Ollama URL must use port 11434" };
    }
    return { ok: true, normalized: parsed.origin };
  }

  if (host === "host.docker.internal") {
    if (normalizedPath) {
      return { ok: false, error: "Ollama URL must not include a path" };
    }
    if (parsed.port !== "11434") {
      return { ok: false, error: "host.docker.internal Ollama URL must use port 11434" };
    }
    return { ok: true, normalized: parsed.origin };
  }

  if (isTailscaleIpv4(host) || isTailscaleIpv6(host)) {
    if (normalizedPath) {
      return { ok: false, error: "Ollama URL must not include a path" };
    }
    if (parsed.port !== "11434") {
      return { ok: false, error: "Tailscale IP Ollama URL must use port 11434" };
    }
    return { ok: true, normalized: parsed.origin };
  }

  if (
    net.isIP(host) === 0 &&
    host.endsWith(".ts.net") &&
    !host.includes("..") &&
    TS_NET_HOST_RE.test(host)
  ) {
    if (parsed.protocol === "http:") {
      if (normalizedPath) {
        return { ok: false, error: "HTTP MagicDNS Ollama URL must not include a path" };
      }
      if (parsed.port !== "11434") {
        return { ok: false, error: "HTTP MagicDNS Ollama URL must use port 11434" };
      }
      return { ok: true, normalized: parsed.origin };
    }
    if (parsed.port === "0") {
      return { ok: false, error: "HTTPS MagicDNS Ollama URL must use a valid port" };
    }
    return { ok: true, normalized: candidateNormalized };
  }

  return {
    ok: false,
    error:
      "Ollama URL must be 'auto', 'off', loopback:11434, host.docker.internal:11434, a Tailscale IP:11434, or a *.ts.net host",
  };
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

  const ipCandidate = normalizeIpLiteral(host);
  if (net.isIP(ipCandidate)) {
    if (isPrivateOrSpecialIp(ipCandidate)) {
      return { ok: false, error: "Target IP address is private, loopback, or reserved" };
    }
    return { ok: true, url: parsed, resolvedIps: [ipCandidate] };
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
    const addr = rec?.address ? normalizeIpLiteral(rec.address) : "";
    if (!addr || isPrivateOrSpecialIp(addr)) {
      return {
        ok: false,
        error: "Target resolves to a private, loopback, CGNAT, or reserved IP address",
      };
    }
    resolvedIps.push(addr);
  }

  return { ok: true, url: parsed, resolvedIps };
}

/**
 * Issue an HTTPS request pinned to pre-validated IP addresses to prevent DNS rebinding
 * (TOCTOU) between validation and TCP/TLS connection. Redirects are never followed.
 */
export function pinnedHttpsRequest(
  url: URL,
  resolvedIps: string[],
  init: PinnedHttpsRequestInit,
): Promise<{ status: number }> {
  if (url.protocol !== "https:") {
    return Promise.reject(new Error("Pinned requests require https://"));
  }

  const validatedEntries: LookupAddress[] = [];
  for (const raw of resolvedIps) {
    const address = normalizeIpLiteral(raw);
    const family = net.isIP(address);
    if ((family === 4 || family === 6) && !isPrivateOrSpecialIp(address)) {
      validatedEntries.push({ address, family });
    }
  }

  if (validatedEntries.length === 0) {
    return Promise.reject(new Error("No valid public pinned IP address available"));
  }

  const cleanHost = normalizeIpLiteral(url.hostname.replace(/\.$/, ""));
  const isIpLiteral = net.isIP(cleanHost) !== 0;
  const sniServername = isIpLiteral ? undefined : url.hostname.replace(/\.$/, "");
  const timeoutMs = init.timeoutMs ?? 5000;

  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  const hasContentLength = Object.keys(headers).some((k) => k.toLowerCase() === "content-length");
  if (init.body !== undefined && !hasContentLength) {
    headers["Content-Length"] = String(Buffer.byteLength(init.body, "utf8"));
  }

  const pinnedLookup: https.RequestOptions["lookup"] = (_hostname, options, callback) => {
    const wantsAll = typeof options === "object" && options !== null && Boolean(options.all);
    const reqFamily =
      typeof options === "object" && options !== null && (options.family === 4 || options.family === 6)
        ? options.family
        : 0;
    const matching = reqFamily
      ? validatedEntries.filter((entry) => entry.family === reqFamily)
      : validatedEntries;

    if (matching.length === 0) {
      const err = Object.assign(new Error("No pinned IP matches requested address family"), {
        code: "ENOTFOUND",
      });
      if (wantsAll) {
        callback(err, []);
      } else {
        callback(err, "");
      }
      return;
    }

    if (wantsAll) {
      callback(null, matching);
    } else {
      callback(null, matching[0].address, matching[0].family);
    }
  };

  return new Promise((resolve, reject) => {
    let settled = false;

    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };

    const req = https.request(
      url,
      {
        method: init.method,
        headers,
        agent: false,
        lookup: pinnedLookup,
        ...(sniServername ? { servername: sniServername } : {}),
      },
      (res) => {
        res.resume();
        done(() => resolve({ status: res.statusCode ?? 0 }));
      },
    );

    const timer = setTimeout(() => {
      req.destroy(new Error("Outbound HTTPS request timed out"));
    }, timeoutMs);

    req.on("error", (err) => {
      done(() => reject(err));
    });

    if (init.body !== undefined) {
      req.write(init.body);
    }
    req.end();
  });
}
