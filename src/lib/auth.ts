// SPDX-License-Identifier: MIT
import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import path from "node:path";
import { atomicWriteJson, getDataDir, readJsonWithRecovery, withFileLockSync } from "./storage";

export const SESSION_COOKIE = "hcc_session";
export const MIN_PASSPHRASE_LENGTH = 12;
export const MIN_SESSION_SECRET_LENGTH = 32;
export const MIN_INGEST_TOKEN_LENGTH = 24;

export const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
} as const;

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
const MAX_RATE_LIMIT_KEYS = 2000;

interface StoredAuthRecord {
  version: 1;
  passphraseSalt?: string;
  passphraseHash?: string;
  sessionSecret: string;
  ingestToken: string;
  sessionEpoch: number;
  supersededEnvIngestHash?: string;
  createdAt: string;
  updatedAt: string;
}

const loginAttempts = new Map<string, number[]>();
const GLOBAL_RATE_LIMIT_KEY = "__global__";
const GLOBAL_LOGIN_MAX_ATTEMPTS = 25;

export function resetLoginRateLimit(): void {
  loginAttempts.clear();
}

function rightmostHeaderValue(value: string | null): string | undefined {
  if (!value) return undefined;
  const parts = value.split(",");
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const trimmed = parts[i]?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

export function getClientIp(request: Request): string {
  // Only trust X-Forwarded-For when TRUST_PROXY=true is explicitly enabled.
  // Never trust X-Real-IP because proxies like Tailscale Serve pass it through from clients.
  if (process.env.TRUST_PROXY === "true") {
    const forwarded = rightmostHeaderValue(request.headers.get("x-forwarded-for"));
    if (forwarded) return forwarded;
  }
  return "127.0.0.1";
}

export function checkLoginRateLimit(
  request: Request,
  now = Date.now(),
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const ip = getClientIp(request);
  const cutoff = now - LOGIN_WINDOW_MS;
  const recent = (loginAttempts.get(ip) ?? []).filter((ts) => ts > cutoff);
  const globalRecent = (loginAttempts.get(GLOBAL_RATE_LIMIT_KEY) ?? []).filter(
    (ts) => ts > cutoff,
  );

  if (recent.length >= LOGIN_MAX_ATTEMPTS) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + LOGIN_WINDOW_MS - now) / 1000),
    );
    loginAttempts.set(ip, recent);
    return { allowed: false, retryAfterSeconds };
  }

  if (globalRecent.length >= GLOBAL_LOGIN_MAX_ATTEMPTS) {
    const oldest = globalRecent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + LOGIN_WINDOW_MS - now) / 1000),
    );
    loginAttempts.set(GLOBAL_RATE_LIMIT_KEY, globalRecent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  globalRecent.push(now);
  if (loginAttempts.size >= MAX_RATE_LIMIT_KEYS && !loginAttempts.has(ip)) {
    const firstKey = loginAttempts.keys().next().value;
    if (firstKey !== undefined && firstKey !== GLOBAL_RATE_LIMIT_KEY) {
      loginAttempts.delete(firstKey);
    }
  }
  loginAttempts.set(ip, recent);
  loginAttempts.set(GLOBAL_RATE_LIMIT_KEY, globalRecent);
  return { allowed: true };
}

export function isSameOriginRequest(request: Request): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") return false;

  try {
    const forwardedHost =
      process.env.TRUST_PROXY === "true"
        ? rightmostHeaderValue(request.headers.get("x-forwarded-host"))?.toLowerCase()
        : undefined;
    const hostHeader = request.headers.get("host")?.trim().toLowerCase();
    const urlHost = new URL(request.url).host.toLowerCase();
    const expectedHost = forwardedHost || hostHeader || urlHost;
    const expectedProto = requestIsHttps(request) ? "https:" : "http:";
    // When expectedProto is "http:" (e.g. Tailscale Serve with TRUST_PROXY off),
    // accept "https:" on the exact same Host without relaxing downgrade protection.
    const protoMatches = (protocol: string): boolean =>
      expectedProto === "https:"
        ? protocol === "https:"
        : protocol === "http:" || protocol === "https:";

    const origin = request.headers.get("origin");
    if (origin !== null) {
      const parsed = new URL(origin);
      return (
        protoMatches(parsed.protocol) &&
        parsed.host.toLowerCase() === expectedHost
      );
    }

    const referer = request.headers.get("referer");
    if (referer !== null) {
      const parsed = new URL(referer);
      return (
        protoMatches(parsed.protocol) &&
        parsed.host.toLowerCase() === expectedHost
      );
    }

    return !secFetchSite || secFetchSite === "same-origin" || secFetchSite === "none";
  } catch {
    return false;
  }
}

export function timingSafeEqualString(left: string, right: string): boolean {
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

export function hashPassphrase(passphrase: string, salt?: string): {
  salt: string;
  hash: string;
} {
  const resolvedSalt = salt || randomBytes(16).toString("hex");
  const derived = scryptSync(passphrase, resolvedSalt, 64).toString("hex");
  return { salt: resolvedSalt, hash: derived };
}

export function verifyPassphraseHash(
  passphrase: string,
  salt: string,
  expectedHash: string,
): boolean {
  try {
    const derived = scryptSync(passphrase, salt, 64);
    const expected = Buffer.from(expectedHash, "hex");
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function authFilePath(): string {
  return path.join(getDataDir(), "auth.json");
}

function ensureStoredAuth(): StoredAuthRecord {
  const filePath = authFilePath();
  const existing = readJsonWithRecovery<Partial<StoredAuthRecord> | null>(filePath, null);
  const now = new Date().toISOString();

  const sessionSecret =
    typeof existing?.sessionSecret === "string" &&
    existing.sessionSecret.length >= MIN_SESSION_SECRET_LENGTH
      ? existing.sessionSecret
      : randomBytes(32).toString("hex");

  const ingestToken =
    typeof existing?.ingestToken === "string" &&
    existing.ingestToken.length >= MIN_INGEST_TOKEN_LENGTH
      ? existing.ingestToken
      : randomBytes(24).toString("base64url");

  const sessionEpoch =
    typeof existing?.sessionEpoch === "number" &&
    Number.isInteger(existing.sessionEpoch) &&
    existing.sessionEpoch >= 1
      ? existing.sessionEpoch
      : 1;

  const record: StoredAuthRecord = {
    version: 1,
    passphraseSalt: existing?.passphraseSalt,
    passphraseHash: existing?.passphraseHash,
    sessionSecret,
    ingestToken,
    sessionEpoch,
    supersededEnvIngestHash: existing?.supersededEnvIngestHash,
    createdAt: existing?.createdAt || now,
    updatedAt: existing?.updatedAt || now,
  };

  if (
    !existing ||
    existing.sessionSecret !== sessionSecret ||
    existing.ingestToken !== ingestToken ||
    existing.sessionEpoch !== sessionEpoch
  ) {
    atomicWriteJson(filePath, record, { privateFile: true });
  }
  return record;
}

function hashTokenFingerprint(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function readEnvPassphrase(): string {
  return (
    process.env.COMMAND_CENTER_PASSPHRASE?.trim() ||
    process.env.DASHBOARD_PASSPHRASE?.trim() ||
    ""
  );
}

function readEnvSessionSecret(): string {
  return (
    process.env.COMMAND_CENTER_SESSION_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    ""
  );
}

function readEnvIngestToken(): string {
  return (
    process.env.COMMAND_CENTER_INGEST_TOKEN?.trim() ||
    process.env.BOT_INGEST_TOKEN?.trim() ||
    ""
  );
}

export interface ResolvedAuthState {
  configured: boolean;
  needsBootstrap: boolean;
  passphraseSource: "env" | "file" | "none";
  sessionSecret: string;
  sessionEpoch: number;
  ingestToken: string;
  ingestTokenSource: "env" | "file";
}

export function getAuthState(): ResolvedAuthState {
  const stored = ensureStoredAuth();
  const envPassphrase = readEnvPassphrase();
  const envSessionSecret = readEnvSessionSecret();
  const envIngestToken = readEnvIngestToken();

  const sessionSecret =
    envSessionSecret.length >= MIN_SESSION_SECRET_LENGTH
      ? envSessionSecret
      : stored.sessionSecret;

  const envIngestActive =
    envIngestToken.length >= MIN_INGEST_TOKEN_LENGTH &&
    stored.supersededEnvIngestHash !== hashTokenFingerprint(envIngestToken);

  const ingestToken = envIngestActive ? envIngestToken : stored.ingestToken;
  const ingestTokenSource: "env" | "file" = envIngestActive ? "env" : "file";

  if (envPassphrase.length >= MIN_PASSPHRASE_LENGTH) {
    return {
      configured: true,
      needsBootstrap: false,
      passphraseSource: "env",
      sessionSecret,
      sessionEpoch: stored.sessionEpoch,
      ingestToken,
      ingestTokenSource,
    };
  }

  if (stored.passphraseSalt && stored.passphraseHash) {
    return {
      configured: true,
      needsBootstrap: false,
      passphraseSource: "file",
      sessionSecret,
      sessionEpoch: stored.sessionEpoch,
      ingestToken,
      ingestTokenSource,
    };
  }

  return {
    configured: false,
    needsBootstrap: true,
    passphraseSource: "none",
    sessionSecret,
    sessionEpoch: stored.sessionEpoch,
    ingestToken,
    ingestTokenSource,
  };
}

export function bootstrapPassphrase(passphrase: string): {
  ok: boolean;
  error?: string;
} {
  return withFileLockSync(authFilePath(), () => {
    const state = getAuthState();
    if (!state.needsBootstrap) {
      return { ok: false, error: "Authentication is already configured" };
    }
    const clean = passphrase.trim();
    if (clean.length < MIN_PASSPHRASE_LENGTH) {
      return {
        ok: false,
        error: `Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters`,
      };
    }
    const stored = ensureStoredAuth();
    const { salt, hash } = hashPassphrase(clean);
    stored.passphraseSalt = salt;
    stored.passphraseHash = hash;
    stored.sessionEpoch = (stored.sessionEpoch || 1) + 1;
    stored.updatedAt = new Date().toISOString();
    atomicWriteJson(authFilePath(), stored, { privateFile: true, backup: true });
    return { ok: true };
  });
}

export function revokeAllDashboardSessions(): void {
  withFileLockSync(authFilePath(), () => {
    const stored = ensureStoredAuth();
    stored.sessionEpoch = (stored.sessionEpoch || 1) + 1;
    stored.updatedAt = new Date().toISOString();
    atomicWriteJson(authFilePath(), stored, { privateFile: true, backup: true });
  });
}

export function isFunnelRequest(request: Request): boolean {
  return request.headers.has("tailscale-funnel-request");
}

export function verifyPassphrase(candidate: string): boolean {
  const clean = String(candidate ?? "").trim();
  if (!clean) return false;
  const envPassphrase = readEnvPassphrase();
  if (envPassphrase.length >= MIN_PASSPHRASE_LENGTH) {
    return timingSafeEqualString(clean, envPassphrase);
  }
  const stored = ensureStoredAuth();
  if (!stored.passphraseSalt || !stored.passphraseHash) {
    return false;
  }
  return verifyPassphraseHash(clean, stored.passphraseSalt, stored.passphraseHash);
}

export function rotateIngestToken(): string {
  return withFileLockSync(authFilePath(), () => {
    const stored = ensureStoredAuth();
    const envIngestToken = readEnvIngestToken();
    stored.ingestToken = randomBytes(24).toString("base64url");
    if (envIngestToken.length >= MIN_INGEST_TOKEN_LENGTH) {
      // Supersede the current env token so rotation takes effect immediately without restart.
      stored.supersededEnvIngestHash = hashTokenFingerprint(envIngestToken);
    } else {
      delete stored.supersededEnvIngestHash;
    }
    stored.updatedAt = new Date().toISOString();
    atomicWriteJson(authFilePath(), stored, { privateFile: true, backup: true });
    return stored.ingestToken;
  });
}

function encodePayload(payload: object): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSessionToken(
  secret: string,
  now = Date.now(),
  epoch?: number,
): string {
  const resolvedEpoch =
    typeof epoch === "number" && Number.isInteger(epoch) && epoch >= 1
      ? epoch
      : ensureStoredAuth().sessionEpoch;
  const payload = encodePayload({
    v: 1,
    epoch: resolvedEpoch,
    iat: now,
    exp: now + SESSION_TTL_MS,
  });
  return `${payload}.${sign(payload, secret)}`;
}

export function verifySessionToken(
  token: string | undefined,
  secret: string,
  now = Date.now(),
  expectedEpoch?: number,
): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, signature] = parts;
  if (!payload || !signature) return false;
  const expected = sign(payload, secret);
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  if (!timingSafeEqual(sigBuf, expBuf)) return false;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { v?: unknown; epoch?: unknown; exp?: unknown };
    if (parsed.v !== 1 || typeof parsed.exp !== "number" || parsed.exp <= now) {
      return false;
    }
    const requiredEpoch =
      typeof expectedEpoch === "number" &&
      Number.isInteger(expectedEpoch) &&
      expectedEpoch >= 1
        ? expectedEpoch
        : ensureStoredAuth().sessionEpoch;
    if (parsed.epoch === undefined) {
      return requiredEpoch === 1;
    }
    if (typeof parsed.epoch !== "number" || !Number.isInteger(parsed.epoch)) {
      return false;
    }
    return parsed.epoch === requiredEpoch;
  } catch {
    return false;
  }
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (key === name) {
      try {
        return decodeURIComponent(trimmed.slice(eq + 1));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function requestIsHttps(request: Request): boolean {
  const hasForwardedProto = request.headers.has("x-forwarded-proto");
  if (process.env.TRUST_PROXY === "true") {
    const forwarded = rightmostHeaderValue(request.headers.get("x-forwarded-proto"));
    if (forwarded) {
      return forwarded.toLowerCase() === "https";
    }
  } else if (hasForwardedProto) {
    // Next.js standalone folds raw X-Forwarded-Proto into request.url.
    // Ignore request.url's scheme when the untrusted header is present.
    return false;
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

function cookieShouldBeSecure(request: Request): boolean {
  if (requestIsHttps(request)) return true;
  if (process.env.TRUST_PROXY === "true") return false;

  const origin = request.headers.get("origin");
  const source = origin !== null ? origin : request.headers.get("referer");
  if (source === null) return false;

  try {
    const parsed = new URL(source);
    if (parsed.protocol !== "https:") return false;
    const hostHeader = request.headers.get("host")?.trim().toLowerCase();
    const expectedHost = hostHeader || new URL(request.url).host.toLowerCase();
    return parsed.host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

export function sessionCookieOptions(request?: Request) {
  const https = request ? cookieShouldBeSecure(request) : false;
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production" && https,
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  };
}

export function isAuthenticatedRequest(request: Request): boolean {
  if (isFunnelRequest(request)) return false;
  const state = getAuthState();
  if (!state.configured) return false;
  const token = readCookie(request, SESSION_COOKIE);
  return verifySessionToken(token, state.sessionSecret, Date.now(), state.sessionEpoch);
}

export function readBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization")?.trim();
  if (!header) return null;
  const match = /^bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}

export function verifyIngestRequest(request: Request): boolean {
  if (isFunnelRequest(request)) return false;
  const provided = readBearerToken(request);
  if (!provided) return false;
  const state = getAuthState();
  return timingSafeEqualString(provided, state.ingestToken);
}

export function maskSecret(value: string): string {
  if (!value) return "";
  if (value.length <= 8) return "••••••••";
  return `${value.slice(0, 4)}••••${value.slice(-4)}`;
}
