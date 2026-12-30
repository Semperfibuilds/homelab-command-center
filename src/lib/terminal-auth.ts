// SPDX-License-Identifier: MIT
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { atomicWriteJson, getDataDir, readJsonWithRecovery, withFileLockSync } from "./storage";

export const TERMINAL_COOKIE = "hcc_term_sess";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_PERIOD = 30;
const TOTP_DIGITS = 6;
const MAX_FAILURES = 5;
const BASE_LOCKOUT_MS = 15 * 60 * 1000;
const MAX_LOCKOUT_MS = 60 * 60 * 1000;
const TERMINAL_SESSION_TTL_MS = 8 * 3600 * 1000;

interface TerminalTotpRecord {
  version: 1;
  secret: string;
  issuer: string;
  account: string;
  enrolledAt: string;
  // Persisted to disk so server restarts NEVER reset lockout or replay protection.
  failures: number;
  lockoutLevel: number;
  lockoutUntilMs: number;
  lastUsedStep: number;
}

interface TerminalKillRecord {
  disabledAt: string;
  reason: string;
}

interface TerminalSession {
  token: string;
  expiresAt: number;
}

interface TerminalSessionStore {
  version: 1;
  sessions: Record<string, number>;
}

const activeSessions = new Map<string, TerminalSession>();

function sessionsFilePath(): string {
  return path.join(getDataDir(), "terminal-sessions.json");
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function readSessionStore(): Record<string, number> {
  const raw = readJsonWithRecovery<Partial<TerminalSessionStore> | null>(
    sessionsFilePath(),
    null,
  );
  if (!raw || typeof raw.sessions !== "object" || !raw.sessions) {
    return {};
  }
  const clean: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw.sessions)) {
    if (typeof value === "number" && Number.isFinite(value)) {
      clean[key] = value;
    }
  }
  return clean;
}

function writeSessionStore(sessions: Record<string, number>): void {
  atomicWriteJson(
    sessionsFilePath(),
    { version: 1, sessions } satisfies TerminalSessionStore,
    { privateFile: true },
  );
}

function totpFilePath(): string {
  return path.join(getDataDir(), "terminal-2fa.json");
}

function killFilePath(): string {
  return path.join(getDataDir(), "terminal.disabled");
}

function auditFilePath(): string {
  return path.join(getDataDir(), "terminal-audit.jsonl");
}

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/, "").replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function computeTotpCode(secretB32: string, step: number): string {
  const key = base32Decode(secretB32);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", key).update(msg).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const bin =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);
  return String(bin % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

export function buildOtpAuthUri(
  secret: string,
  account = "owner@example.ts.net",
  issuer = "Homelab Command Center",
): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_PERIOD}`;
}

export function isTerminalFeatureEnabled(): boolean {
  return ["1", "true", "yes"].includes(
    (process.env.TERMINAL_ENABLED || "").trim().toLowerCase(),
  );
}

export function isTerminalKilled(): boolean {
  return fs.existsSync(killFilePath());
}

export function setTerminalKillSwitch(active: boolean, reason = ""): void {
  if (active) {
    revokeAllTerminalSessions();
    atomicWriteJson(
      killFilePath(),
      { disabledAt: new Date().toISOString(), reason } satisfies TerminalKillRecord,
      { privateFile: true },
    );
    appendTerminalAudit("kill_switch_on", reason);
  } else {
    try {
      fs.unlinkSync(killFilePath());
    } catch {
      // Already clear
    }
    appendTerminalAudit("kill_switch_off", reason);
  }
}

export function appendTerminalAudit(event: string, detail = ""): void {
  const filePath = auditFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const entry = {
    ts: new Date().toISOString(),
    event,
    detail: detail.slice(0, 240),
  };
  fs.appendFileSync(filePath, `${JSON.stringify(entry)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
}

export function readTerminalAudit(limit = 25): { ts: string; event: string; detail: string }[] {
  const filePath = auditFilePath();
  if (!fs.existsSync(filePath)) return [];
  try {
    const lines = fs.readFileSync(filePath, "utf8").trim().split("\n").filter(Boolean);
    return lines
      .slice(-limit)
      .reverse()
      .map((line) => JSON.parse(line) as { ts: string; event: string; detail: string });
  } catch {
    return [];
  }
}

export function getTotpRecord(): TerminalTotpRecord | null {
  const rec = readJsonWithRecovery<TerminalTotpRecord | null>(totpFilePath(), null);
  if (!rec || typeof rec.secret !== "string" || rec.secret.length < 16) return null;
  return {
    version: 1,
    secret: rec.secret,
    issuer: rec.issuer || "Homelab Command Center",
    account: rec.account || "owner@example.ts.net",
    enrolledAt: rec.enrolledAt || new Date().toISOString(),
    failures: Number.isFinite(rec.failures) ? rec.failures : 0,
    lockoutLevel: Number.isFinite(rec.lockoutLevel) ? rec.lockoutLevel : 0,
    lockoutUntilMs: Number.isFinite(rec.lockoutUntilMs) ? rec.lockoutUntilMs : 0,
    lastUsedStep: Number.isFinite(rec.lastUsedStep) ? rec.lastUsedStep : -1,
  };
}

export function enrollTotp(account = "owner@example.ts.net"): {
  secret: string;
  otpauthUri: string;
} {
  return withFileLockSync(totpFilePath(), () => {
    const secret = generateTotpSecret();
    const record: TerminalTotpRecord = {
      version: 1,
      secret,
      issuer: "Homelab Command Center",
      account,
      enrolledAt: new Date().toISOString(),
      failures: 0,
      lockoutLevel: 0,
      lockoutUntilMs: 0,
      lastUsedStep: -1,
    };
    atomicWriteJson(totpFilePath(), record, { privateFile: true });
    revokeAllTerminalSessions();
    appendTerminalAudit("totp_enrolled", `Enrolled 2FA for ${account}`);
    return {
      secret,
      otpauthUri: buildOtpAuthUri(secret, account, record.issuer),
    };
  });
}

export function verifyTerminalTotp(
  rawCode: string,
  nowMs = Date.now(),
): { ok: true; sessionToken: string } | { ok: false; error: string; lockedUntilMs?: number } {
  return withFileLockSync(totpFilePath(), () => {
    const record = getTotpRecord();
    if (!record) {
      return { ok: false, error: "2FA is not enrolled yet." };
    }

    if (nowMs < record.lockoutUntilMs) {
      const waitMin = Math.max(1, Math.ceil((record.lockoutUntilMs - nowMs) / 60_000));
      return {
        ok: false,
        error: `Too many failed attempts. Locked for ${waitMin} more minute(s).`,
        lockedUntilMs: record.lockoutUntilMs,
      };
    }

    const cleaned = String(rawCode || "").replace(/\D/g, "");
    if (cleaned.length !== TOTP_DIGITS) {
      return { ok: false, error: "Enter a 6-digit authenticator code." };
    }

    const currentStep = Math.floor(nowMs / 1000 / TOTP_PERIOD);
    let matchedStep: number | null = null;
    for (const delta of [-1, 0, 1]) {
      const candidateStep = currentStep + delta;
      if (candidateStep <= record.lastUsedStep) continue;
      const expected = computeTotpCode(record.secret, candidateStep);
      if (timingSafeEqual(Buffer.from(expected), Buffer.from(cleaned))) {
        matchedStep = candidateStep;
        break;
      }
    }

    if (matchedStep !== null) {
      record.lastUsedStep = matchedStep;
      record.failures = 0;
      record.lockoutLevel = 0;
      record.lockoutUntilMs = 0;
      atomicWriteJson(totpFilePath(), record, { privateFile: true });

      const token = randomBytes(32).toString("base64url");
      const expiresAt = nowMs + TERMINAL_SESSION_TTL_MS;
      activeSessions.set(token, { token, expiresAt });
      withFileLockSync(sessionsFilePath(), () => {
        const sessions = readSessionStore();
        for (const [k, exp] of Object.entries(sessions)) {
          if (exp <= nowMs) delete sessions[k];
        }
        sessions[hashSessionToken(token)] = expiresAt;
        writeSessionStore(sessions);
      });
      appendTerminalAudit("unlock_ok", "Unlocked terminal session with TOTP");
      return { ok: true, sessionToken: token };
    }

    record.failures += 1;
    if (record.failures >= MAX_FAILURES) {
      record.lockoutLevel += 1;
      const duration = Math.min(
        MAX_LOCKOUT_MS,
        BASE_LOCKOUT_MS * 2 ** (record.lockoutLevel - 1),
      );
      record.lockoutUntilMs = nowMs + duration;
      // Keep failure count persisted rather than resetting to 0 until a valid unlock occurs.
      atomicWriteJson(totpFilePath(), record, { privateFile: true });
      appendTerminalAudit(
        "unlock_locked",
        `Locked for ${Math.round(duration / 60_000)}m after ${record.failures} failed attempts`,
      );
      return {
        ok: false,
        error: `Invalid code. Terminal locked for ${Math.round(duration / 60_000)} minutes.`,
        lockedUntilMs: record.lockoutUntilMs,
      };
    }

    atomicWriteJson(totpFilePath(), record, { privateFile: true });
    appendTerminalAudit("unlock_failed", `Failed attempt ${record.failures}/${MAX_FAILURES}`);
    return { ok: false, error: "Invalid authenticator code." };
  });
}

export function validateTerminalSession(token: string | undefined, nowMs = Date.now()): boolean {
  if (!token || isTerminalKilled()) return false;
  const key = hashSessionToken(token);
  const sessions = readSessionStore();
  const expiresAt = sessions[key];
  if (typeof expiresAt !== "number") {
    activeSessions.delete(token);
    return false;
  }
  if (expiresAt <= nowMs) {
    activeSessions.delete(token);
    withFileLockSync(sessionsFilePath(), () => {
      const latest = readSessionStore();
      if (typeof latest[key] === "number" && latest[key]! <= nowMs) {
        delete latest[key];
        writeSessionStore(latest);
      }
    });
    return false;
  }
  return true;
}

export function revokeTerminalSession(token: string | undefined): void {
  if (!token) return;
  activeSessions.delete(token);
  withFileLockSync(sessionsFilePath(), () => {
    const sessions = readSessionStore();
    const key = hashSessionToken(token);
    if (key in sessions) {
      delete sessions[key];
      writeSessionStore(sessions);
    }
  });
}

export function revokeAllTerminalSessions(): void {
  activeSessions.clear();
  withFileLockSync(sessionsFilePath(), () => {
    writeSessionStore({});
  });
}

export function getTerminalStatus(sessionToken?: string) {
  const rec = getTotpRecord();
  const now = Date.now();
  return {
    enabled: isTerminalFeatureEnabled(),
    enrolled: Boolean(rec),
    killed: isTerminalKilled(),
    unlocked: validateTerminalSession(sessionToken, now),
    lockedUntilMs: rec && rec.lockoutUntilMs > now ? rec.lockoutUntilMs : 0,
    failures: rec?.failures ?? 0,
    audit: readTerminalAudit(20),
  };
}
