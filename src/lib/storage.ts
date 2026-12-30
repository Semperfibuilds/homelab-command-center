// SPDX-License-Identifier: MIT
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function getDataDir(): string {
  const configured = process.env.DATA_DIR?.trim();
  if (configured) {
    return path.resolve(/* turbopackIgnore: true */ configured);
  }
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), "data");
}

const LOCK_STALE_MS = 10_000;
const SYNC_LOCK_TIMEOUT_MS = 2_000;
const ASYNC_LOCK_TIMEOUT_MS = 5_000;
const LOCK_RETRY_MS = 5;
const asyncLockQueues = new Map<string, Promise<unknown>>();
const syncSleepBuffer = new Int32Array(new SharedArrayBuffer(4));

function sleepSync(ms: number): void {
  Atomics.wait(syncSleepBuffer, 0, 0, ms);
}

function tryRecoverStaleLock(lockPath: string): boolean {
  try {
    const stat = fs.statSync(/* turbopackIgnore: true */ lockPath);
    if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
      fs.unlinkSync(lockPath);
      return true;
    }
  } catch {
    // Lock already removed or inaccessible
  }
  return false;
}

function tryAcquireLockFile(lockPath: string): number | null {
  try {
    const fd = fs.openSync(/* turbopackIgnore: true */ lockPath, "wx", 0o600);
    try {
      fs.writeFileSync(fd, `${process.pid}:${Date.now()}\n`, "utf8");
    } catch {
      // Lock metadata is best-effort
    }
    return fd;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "EEXIST") {
      return null;
    }
    throw err;
  }
}

function releaseLockFile(lockPath: string, fd: number): void {
  try {
    fs.closeSync(fd);
  } catch {
    // Already closed
  }
  try {
    fs.unlinkSync(lockPath);
  } catch {
    // Already removed
  }
}

export async function withFileLock<T>(
  filePath: string,
  fn: () => Promise<T> | T,
): Promise<T> {
  const resolved = path.resolve(/* turbopackIgnore: true */ filePath);
  const previous = asyncLockQueues.get(resolved) ?? Promise.resolve();

  let releaseQueue!: () => void;
  const next = new Promise<void>((resolve) => {
    releaseQueue = resolve;
  });
  const chained = previous.then(() => next);
  asyncLockQueues.set(resolved, chained);

  await previous;

  try {
    fs.mkdirSync(/* turbopackIgnore: true */ path.dirname(resolved), { recursive: true, mode: 0o700 });
    const lockPath = `${resolved}.lock`;
    const deadline = Date.now() + ASYNC_LOCK_TIMEOUT_MS;
    let fd: number | null = null;

    while (fd === null) {
      fd = tryAcquireLockFile(lockPath);
      if (fd !== null) break;
      if (tryRecoverStaleLock(lockPath)) {
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error(`Timed out acquiring lock for ${path.basename(resolved)}`);
      }
      await new Promise<void>((resolve) => setTimeout(resolve, LOCK_RETRY_MS));
    }

    try {
      return await fn();
    } finally {
      releaseLockFile(lockPath, fd);
    }
  } finally {
    releaseQueue();
    if (asyncLockQueues.get(resolved) === chained) {
      asyncLockQueues.delete(resolved);
    }
  }
}

export function withFileLockSync<T>(filePath: string, fn: () => T): T {
  const resolved = path.resolve(/* turbopackIgnore: true */ filePath);
  fs.mkdirSync(/* turbopackIgnore: true */ path.dirname(resolved), { recursive: true, mode: 0o700 });
  const lockPath = `${resolved}.lock`;
  const deadline = Date.now() + SYNC_LOCK_TIMEOUT_MS;
  let fd: number | null = null;

  while (fd === null) {
    fd = tryAcquireLockFile(lockPath);
    if (fd !== null) break;
    if (tryRecoverStaleLock(lockPath)) {
      continue;
    }
    if (Date.now() >= deadline) {
      throw new Error(`Timed out acquiring lock for ${path.basename(resolved)}`);
    }
    sleepSync(LOCK_RETRY_MS);
  }

  try {
    return fn();
  } finally {
    releaseLockFile(lockPath, fd);
  }
}

function resolveComparablePath(target: string): string {
  const resolved = path.resolve(/* turbopackIgnore: true */ target);
  try {
    return fs.realpathSync(/* turbopackIgnore: true */ resolved);
  } catch {
    return resolved;
  }
}

function isSharedOrSystemDir(dir: string): boolean {
  const candidates = [
    path.parse(path.resolve(/* turbopackIgnore: true */ dir)).root,
    "/",
    "/tmp",
    "/var/tmp",
    os.tmpdir(),
    os.homedir(),
  ];
  const resolved = path.resolve(/* turbopackIgnore: true */ dir);
  const real = resolveComparablePath(dir);
  const normalizeCase = (value: string) =>
    process.platform === "win32" ? value.toLowerCase() : value;
  const targetSet = new Set([normalizeCase(resolved), normalizeCase(real)]);

  for (const candidate of candidates) {
    if (!candidate) continue;
    if (
      targetSet.has(normalizeCase(path.resolve(/* turbopackIgnore: true */ candidate))) ||
      targetSet.has(normalizeCase(resolveComparablePath(candidate)))
    ) {
      return true;
    }
  }
  return false;
}

export function ensureDataDir(dir = getDataDir()): string {
  const existed = fs.existsSync(/* turbopackIgnore: true */ dir);
  fs.mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true, mode: 0o700 });
  if (!existed && process.platform !== "win32" && !isSharedOrSystemDir(dir)) {
    try {
      fs.chmodSync(dir, 0o700);
    } catch {
      // Ignore on bind mounts or filesystems without POSIX permissions
    }
  }
  return dir;
}

export function atomicWriteJson(
  filePath: string,
  data: unknown,
  options: { privateFile?: boolean; backup?: boolean } = {},
): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });

  const serialized = JSON.stringify(data, null, 2);
  if (options.backup && fs.existsSync(/* turbopackIgnore: true */ filePath)) {
    const bakPath = `${filePath}.bak`;
    try {
      fs.copyFileSync(filePath, bakPath);
      if (options.privateFile && process.platform !== "win32") {
        try {
          fs.chmodSync(bakPath, 0o600);
        } catch {
          // Ignore on filesystems without POSIX permissions
        }
      }
    } catch {
      // Best-effort backup
    }
  }

  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}`;
  fs.writeFileSync(tmpPath, serialized, {
    encoding: "utf8",
    mode: options.privateFile ? 0o600 : 0o644,
  });
  if (options.privateFile && process.platform !== "win32") {
    try {
      fs.chmodSync(tmpPath, 0o600);
    } catch {
      // Ignore on filesystems without POSIX permissions
    }
  }
  fs.renameSync(tmpPath, filePath);
}

export function readJsonWithRecovery<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(/* turbopackIgnore: true */ filePath)) {
    return structuredClone(fallback);
  }
  try {
    const raw = fs.readFileSync(/* turbopackIgnore: true */ filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    // Quarantine corrupt file so history is never silently wiped
    const tag = new Date().toISOString().replace(/[:.]/g, "-");
    try {
      fs.renameSync(filePath, `${filePath}.corrupt.${tag}`);
    } catch {
      // Ignore rename error
    }
    const bakPath = `${filePath}.bak`;
    if (fs.existsSync(/* turbopackIgnore: true */ bakPath)) {
      try {
        const bakRaw = fs.readFileSync(/* turbopackIgnore: true */ bakPath, "utf8");
        return JSON.parse(bakRaw) as T;
      } catch {
        // Fall through to default
      }
    }
    return structuredClone(fallback);
  }
}
