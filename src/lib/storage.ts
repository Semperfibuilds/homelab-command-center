// SPDX-License-Identifier: MIT
import fs from "node:fs";
import path from "node:path";

export function getDataDir(): string {
  const configured = process.env.DATA_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), "data");
}

export function ensureDataDir(dir = getDataDir()): string {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function atomicWriteJson(
  filePath: string,
  data: unknown,
  options: { privateFile?: boolean; backup?: boolean } = {},
): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const serialized = JSON.stringify(data, null, 2);
  if (options.backup && fs.existsSync(filePath)) {
    try {
      fs.copyFileSync(filePath, `${filePath}.bak`);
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
  if (!fs.existsSync(filePath)) {
    return structuredClone(fallback);
  }
  try {
    const raw = fs.readFileSync(filePath, "utf8");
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
    if (fs.existsSync(bakPath)) {
      try {
        const bakRaw = fs.readFileSync(bakPath, "utf8");
        return JSON.parse(bakRaw) as T;
      } catch {
        // Fall through to default
      }
    }
    return structuredClone(fallback);
  }
}
