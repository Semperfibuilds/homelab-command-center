// SPDX-License-Identifier: MIT
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getRuntimeConfig, updateRuntimeConfig } from "../src/lib/config-store";
import {
  atomicWriteJson,
  ensureDataDir,
  readJsonWithRecovery,
  withFileLock,
  withFileLockSync,
} from "../src/lib/storage";

let tmpDir: string;
let originalDataDir: string | undefined;

beforeEach(() => {
  originalDataDir = process.env.DATA_DIR;
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-storage-sec-"));
  process.env.DATA_DIR = tmpDir;
});

afterEach(() => {
  if (originalDataDir === undefined) {
    delete process.env.DATA_DIR;
  } else {
    process.env.DATA_DIR = originalDataDir;
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("storage permissions (M-05)", () => {
  it("writes config.json and config.json.bak with mode 0600 on POSIX", () => {
    const first = updateRuntimeConfig({
      webhookUrl: "https://example.invalid/webhook/first-token",
    });
    expect(first.webhookUrl).toBe("https://example.invalid/webhook/first-token");

    const second = updateRuntimeConfig({
      webhookUrl: "https://example.invalid/webhook/second-token",
    });
    expect(second.webhookUrl).toBe("https://example.invalid/webhook/second-token");

    const cfgPath = path.join(tmpDir, "config.json");
    const bakPath = path.join(tmpDir, "config.json.bak");
    expect(fs.existsSync(cfgPath)).toBe(true);
    expect(fs.existsSync(bakPath)).toBe(true);
    expect(getRuntimeConfig().webhookUrl).toBe(
      "https://example.invalid/webhook/second-token",
    );

    if (process.platform !== "win32") {
      expect(fs.statSync(cfgPath).mode & 0o777).toBe(0o600);
      expect(fs.statSync(bakPath).mode & 0o777).toBe(0o600);
    }
  });

  it("sets data directory mode to 0700 on POSIX", () => {
    const dataSubdir = path.join(tmpDir, "secure-data");
    ensureDataDir(dataSubdir);
    expect(fs.existsSync(dataSubdir)).toBe(true);
    if (process.platform !== "win32") {
      expect(fs.statSync(dataSubdir).mode & 0o777).toBe(0o700);
    }
  });

  it("does not throw or alter permissions when called on os.tmpdir()", () => {
    const sysTmp = os.tmpdir();
    const beforeMode = fs.statSync(sysTmp).mode & 0o777;
    expect(() => ensureDataDir(sysTmp)).not.toThrow();
    const afterMode = fs.statSync(sysTmp).mode & 0o777;
    expect(afterMode).toBe(beforeMode);
  });

  it("tightens backup permissions when privateFile is enabled", () => {
    const target = path.join(tmpDir, "secret.json");
    const bak = `${target}.bak`;
    atomicWriteJson(target, { step: 1 }, { privateFile: true, backup: true });
    fs.writeFileSync(bak, JSON.stringify({ step: 0 }), { mode: 0o644 });
    atomicWriteJson(target, { step: 2 }, { privateFile: true, backup: true });

    expect(fs.existsSync(bak)).toBe(true);
    if (process.platform !== "win32") {
      expect(fs.statSync(target).mode & 0o777).toBe(0o600);
      expect(fs.statSync(bak).mode & 0o777).toBe(0o600);
    }
  });

  it("hardens /data directory permissions in Dockerfile", () => {
    const dockerfile = fs.readFileSync(
      path.resolve(__dirname, "..", "Dockerfile"),
      "utf8",
    );
    const chownIdx = dockerfile.indexOf("chown -R nextjs:nodejs /data");
    const chmodIdx = dockerfile.indexOf("chmod 700 /data");
    expect(chownIdx).toBeGreaterThan(-1);
    expect(chmodIdx).toBeGreaterThan(chownIdx);
  });
});

describe("file locking (M-08)", () => {
  it("serializes 20 concurrent async read-modify-write increments without losing updates", async () => {
    const counterPath = path.join(tmpDir, "counter.json");
    atomicWriteJson(counterPath, { count: 0 });

    const tasks = Array.from({ length: 20 }, (_, idx) =>
      withFileLock(counterPath, async () => {
        const current = readJsonWithRecovery<{ count: number }>(counterPath, {
          count: 0,
        });
        // Yield across microtasks/timers so unsynchronized mutations would collide.
        await new Promise<void>((resolve) => setTimeout(resolve, idx % 3));
        atomicWriteJson(counterPath, { count: current.count + 1 });
      }),
    );

    await Promise.all(tasks);

    const finalState = readJsonWithRecovery<{ count: number }>(counterPath, {
      count: 0,
    });
    expect(finalState.count).toBe(20);
    expect(fs.existsSync(`${counterPath}.lock`)).toBe(false);
  });

  it("recovers from stale lockfiles in withFileLock without deadlocking", async () => {
    const target = path.join(tmpDir, "stale-async.json");
    const lockPath = `${target}.lock`;
    fs.writeFileSync(lockPath, "99999:0\n", "utf8");
    const staleTime = new Date(Date.now() - 15_000);
    fs.utimesSync(lockPath, staleTime, staleTime);

    const result = await withFileLock(target, async () => {
      atomicWriteJson(target, { recovered: true });
      return "ok";
    });

    expect(result).toBe("ok");
    expect(readJsonWithRecovery(target, { recovered: false })).toEqual({
      recovered: true,
    });
    expect(fs.existsSync(lockPath)).toBe(false);
  });

  it("recovers from stale lockfiles in withFileLockSync without deadlocking", () => {
    const target = path.join(tmpDir, "stale-sync.json");
    const lockPath = `${target}.lock`;
    fs.writeFileSync(lockPath, "99999:0\n", "utf8");
    const staleTime = new Date(Date.now() - 15_000);
    fs.utimesSync(lockPath, staleTime, staleTime);

    const result = withFileLockSync(target, () => {
      atomicWriteJson(target, { recovered: true });
      return 42;
    });

    expect(result).toBe(42);
    expect(readJsonWithRecovery(target, { recovered: false })).toEqual({
      recovered: true,
    });
    expect(fs.existsSync(lockPath)).toBe(false);
  });

  it("releases locks and queue waiters when the callback throws", async () => {
    const target = path.join(tmpDir, "throw-test.json");
    await expect(
      withFileLock(target, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    const after = await withFileLock(target, async () => "recovered");
    expect(after).toBe("recovered");
    expect(fs.existsSync(`${target}.lock`)).toBe(false);
  });
});

describe("Turbopack file tracing guards", () => {
  it("marks dynamic path and filesystem calls in storage.ts with turbopackIgnore", () => {
    const source = fs.readFileSync(
      path.resolve(__dirname, "..", "src", "lib", "storage.ts"),
      "utf8",
    );
    expect(source).toContain("path.resolve(/* turbopackIgnore: true */ candidate)");
    expect(source).toContain("fs.existsSync(/* turbopackIgnore: true */ dir)");
    expect(source).toContain("fs.realpathSync(/* turbopackIgnore: true */ resolved)");
    expect(source).toContain("fs.mkdirSync(/* turbopackIgnore: true */ dir");
    expect(source).toContain("fs.existsSync(/* turbopackIgnore: true */ filePath)");
    expect(source).toContain("fs.readFileSync(/* turbopackIgnore: true */ filePath");
    expect(source).toContain("fs.existsSync(/* turbopackIgnore: true */ bakPath)");
    expect(source).toContain("fs.readFileSync(/* turbopackIgnore: true */ bakPath");
  });
});
