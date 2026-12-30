// SPDX-License-Identifier: MIT
import { randomBytes, randomUUID } from "node:crypto";
import https from "node:https";
import path from "node:path";
import { atomicWriteJson, getDataDir, readJsonWithRecovery } from "./storage";
import type { SpeedTestEntry } from "./types";

const SPEEDTEST_HOST = "speed.cloudflare.com";
const QUICK_DOWN_BYTES = 10_000_000;
const QUICK_UP_BYTES = 2_000_000;
const FIBER_STREAMS = 4;
const FIBER_CHUNK_DOWN_BYTES = 20_000_000;
const FIBER_CHUNK_UP_BYTES = 4_000_000;
const FIBER_MAX_DOWN_BYTES = 160_000_000;
const FIBER_MAX_UP_BYTES = 48_000_000;
const FIBER_MAX_MS = 4500;
const COOLDOWN_SUCCESS_MS = 60_000;
const COOLDOWN_FAIL_MS = 15_000;

interface SpeedTestFile {
  history: SpeedTestEntry[];
}

let running = false;
let cooldownUntil = 0;

function speedFilePath(): string {
  return path.join(getDataDir(), "speedtests.json");
}

export function getSpeedTestHistory(): {
  history: SpeedTestEntry[];
  running: boolean;
  cooldownSec: number;
} {
  const data = readJsonWithRecovery<SpeedTestFile>(speedFilePath(), { history: [] });
  const remaining = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
  return {
    history: Array.isArray(data.history) ? data.history.slice(-60) : [],
    running,
    cooldownSec: remaining,
  };
}

/**
 * Pure helper to calculate confirmed upload throughput.
 * Fixes the source bug where reserved bytes were counted even when an upload stream failed.
 */
export function computeConfirmedThroughputMbps(
  confirmedBytes: number,
  elapsedMs: number,
): number {
  if (confirmedBytes <= 0 || elapsedMs <= 0) {
    throw new Error("No upload bytes were confirmed by the remote endpoint");
  }
  const sec = Math.max(0.05, elapsedMs / 1000);
  return Math.round(((confirmedBytes * 8) / (sec * 1_000_000)) * 10) / 10;
}

function httpsGetBytes(requestPath: string, timeoutMs: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: SPEEDTEST_HOST,
        port: 443,
        path: requestPath,
        method: "GET",
        headers: { "User-Agent": "HomelabCommandCenter/1.0" },
        timeout: timeoutMs,
      },
      (res) => {
        if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          reject(new Error(`Download probe returned HTTP ${res.statusCode ?? 0}`));
          return;
        }
        let bytes = 0;
        res.on("data", (chunk: Buffer) => {
          bytes += chunk.length;
        });
        res.on("end", () => resolve(bytes));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => {
      req.destroy(new Error("Download probe timed out"));
    });
    req.on("error", reject);
    req.end();
  });
}

function httpsPostConfirmed(payload: Buffer, timeoutMs: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: SPEEDTEST_HOST,
        port: 443,
        path: "/__up",
        method: "POST",
        headers: {
          "User-Agent": "HomelabCommandCenter/1.0",
          "Content-Type": "application/octet-stream",
          "Content-Length": payload.length,
        },
        timeout: timeoutMs,
      },
      (res) => {
        res.resume();
        res.on("end", () => {
          // Only count uploaded bytes once the server returns an explicit 2xx acknowledgement.
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            resolve(payload.length);
          } else {
            reject(new Error(`Upload endpoint returned HTTP ${res.statusCode ?? 0}`));
          }
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => {
      req.destroy(new Error("Upload probe timed out"));
    });
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

async function measureLatency(): Promise<{ latencyMs: number; jitterMs: number }> {
  const samples: number[] = [];
  for (let i = 0; i < 4; i += 1) {
    const t0 = performance.now();
    await httpsGetBytes("/__down?bytes=0", 8000);
    const dt = performance.now() - t0;
    if (i > 0) samples.push(dt);
  }
  const latencyMs = Math.round(Math.min(...samples) * 10) / 10;
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const variance =
    samples.reduce((sum, v) => sum + (v - mean) ** 2, 0) / samples.length;
  const jitterMs = Math.round(Math.sqrt(variance) * 10) / 10;
  return { latencyMs, jitterMs };
}

async function runLiveTransfer(mode: "quick" | "fiber"): Promise<SpeedTestEntry> {
  const { latencyMs, jitterMs } = await measureLatency();

  if (mode === "quick") {
    const dlStart = performance.now();
    const bytesDown = await httpsGetBytes(`/__down?bytes=${QUICK_DOWN_BYTES}`, 25_000);
    const downloadMbps = computeConfirmedThroughputMbps(bytesDown, performance.now() - dlStart);

    // Use incompressible random bytes and only count server-acknowledged uploads.
    const uploadBuf = randomBytes(QUICK_UP_BYTES);
    const ulStart = performance.now();
    const confirmedUploadBytes = await httpsPostConfirmed(uploadBuf, 25_000);
    const uploadMbps = computeConfirmedThroughputMbps(
      confirmedUploadBytes,
      performance.now() - ulStart,
    );

    return {
      id: `st-${randomUUID().slice(0, 8)}`,
      ts: new Date().toISOString(),
      mode,
      downloadMbps,
      uploadMbps,
      latencyMs,
      jitterMs,
      bytesDown,
      bytesUp: uploadBuf.length,
      confirmedUploadBytes,
      endpoint: `Cloudflare Speed (${SPEEDTEST_HOST})`,
      simulated: false,
    };
  }

  // Parallel 4-stream Fiber mode with strict byte/time caps and confirmed upload accounting.
  let dlReserved = 0;
  let dlConfirmed = 0;
  const dlStart = performance.now();

  await Promise.all(
    Array.from({ length: FIBER_STREAMS }, async () => {
      while (performance.now() - dlStart < FIBER_MAX_MS) {
        const remaining = FIBER_MAX_DOWN_BYTES - dlReserved;
        if (remaining <= 0) break;
        const size = Math.min(FIBER_CHUNK_DOWN_BYTES, remaining);
        dlReserved += size;
        try {
          const got = await httpsGetBytes(`/__down?bytes=${size}`, 10_000);
          dlConfirmed += got;
        } catch {
          break;
        }
      }
    }),
  );
  const downloadMbps = computeConfirmedThroughputMbps(dlConfirmed, performance.now() - dlStart);

  const upChunk = randomBytes(FIBER_CHUNK_UP_BYTES);
  let ulReserved = 0;
  let ulConfirmed = 0;
  const ulStart = performance.now();

  await Promise.all(
    Array.from({ length: FIBER_STREAMS }, async () => {
      while (performance.now() - ulStart < FIBER_MAX_MS) {
        const remaining = FIBER_MAX_UP_BYTES - ulReserved;
        if (remaining <= 0) break;
        const size = Math.min(upChunk.length, remaining);
        ulReserved += size;
        const slice = size === upChunk.length ? upChunk : upChunk.subarray(0, size);
        try {
          const acked = await httpsPostConfirmed(slice, 12_000);
          ulConfirmed += acked;
        } catch {
          break;
        }
      }
    }),
  );
  const uploadMbps = computeConfirmedThroughputMbps(ulConfirmed, performance.now() - ulStart);

  return {
    id: `st-${randomUUID().slice(0, 8)}`,
    ts: new Date().toISOString(),
    mode: "fiber",
    downloadMbps,
    uploadMbps,
    latencyMs,
    jitterMs,
    bytesDown: dlConfirmed,
    bytesUp: ulReserved,
    confirmedUploadBytes: ulConfirmed,
    endpoint: `Cloudflare Speed 4-Stream (${SPEEDTEST_HOST})`,
    simulated: false,
  };
}

export async function runSpeedTest(options: {
  mode: "quick" | "fiber";
  demoMode: boolean;
}): Promise<{ ok: true; entry: SpeedTestEntry; history: SpeedTestEntry[] } | { ok: false; status: number; error: string; retryAfterSec?: number }> {
  const now = Date.now();
  if (now < cooldownUntil) {
    const retryAfterSec = Math.max(1, Math.ceil((cooldownUntil - now) / 1000));
    return {
      ok: false,
      status: 429,
      error: `Speed test rate-limited. Wait ${retryAfterSec}s before running again.`,
      retryAfterSec,
    };
  }
  if (running) {
    return { ok: false, status: 409, error: "A speed test is already in progress." };
  }

  running = true;
  try {
    let entry: SpeedTestEntry;
    if (options.demoMode) {
      // Clearly marked as Demo Simulation so fake speeds are never mistaken for live tests.
      const base = options.mode === "fiber" ? 890 : 410;
      const jitter = Math.round((Math.random() * 0.8 + 0.6) * 10) / 10;
      const down = Math.round((base + Math.random() * 45) * 10) / 10;
      const up = Math.round((base * 0.91 + Math.random() * 35) * 10) / 10;
      const bytesUp = options.mode === "fiber" ? 48_000_000 : QUICK_UP_BYTES;
      entry = {
        id: `demo-st-${randomUUID().slice(0, 6)}`,
        ts: new Date().toISOString(),
        mode: options.mode,
        downloadMbps: down,
        uploadMbps: up,
        latencyMs: options.mode === "fiber" ? 8.9 : 11.4,
        jitterMs: jitter,
        bytesDown: options.mode === "fiber" ? 160_000_000 : QUICK_DOWN_BYTES,
        bytesUp,
        confirmedUploadBytes: bytesUp,
        endpoint: "Demo simulation",
        simulated: true,
      };
    } else {
      entry = await runLiveTransfer(options.mode);
    }

    cooldownUntil = Date.now() + COOLDOWN_SUCCESS_MS;
    const data = readJsonWithRecovery<SpeedTestFile>(speedFilePath(), { history: [] });
    const history = [...(Array.isArray(data.history) ? data.history : []), entry].slice(-60);
    atomicWriteJson(speedFilePath(), { history }, { backup: true });
    return { ok: true, entry, history };
  } catch (err) {
    cooldownUntil = Date.now() + COOLDOWN_FAIL_MS;
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : "Speed test failed",
      retryAfterSec: Math.ceil(COOLDOWN_FAIL_MS / 1000),
    };
  } finally {
    running = false;
  }
}

export function resetSpeedTestStateForTests(): void {
  running = false;
  cooldownUntil = 0;
}
