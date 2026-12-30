import path from "node:path";
import { assertBotIngestPayload, createEmptyCommandCenterState } from "./bot-schema";
import { getRuntimeConfig } from "./config-store";
import { buildDemoCommandCenterState } from "./demo-data";
import { atomicWriteJson, getDataDir, readJsonWithRecovery } from "./storage";
import type { BotsStateResponse, CommandCenterState } from "./types";

interface StoredBotsFile {
  syncedAt: string;
  state: CommandCenterState;
}

function botsStatePath(): string {
  return path.join(getDataDir(), "bots-state.json");
}

export function readStoredLiveBotsState(): StoredBotsFile | null {
  const raw = readJsonWithRecovery<StoredBotsFile | null>(botsStatePath(), null);
  if (!raw || !raw.state) return null;
  try {
    const normalized = assertBotIngestPayload(raw.state);
    return {
      syncedAt: typeof raw.syncedAt === "string" ? raw.syncedAt : normalized.generatedAt,
      state: normalized,
    };
  } catch {
    return null;
  }
}

export function saveLiveBotsState(rawPayload: unknown): StoredBotsFile {
  const normalized = assertBotIngestPayload(rawPayload);
  const record: StoredBotsFile = {
    syncedAt: new Date().toISOString(),
    state: normalized,
  };
  atomicWriteJson(botsStatePath(), record, { backup: true });
  return record;
}

export function getBotsStateResponse(): BotsStateResponse {
  const config = getRuntimeConfig();
  const stored = readStoredLiveBotsState();

  // If live bot ingest data has been received and user is not explicitly forcing demo mode,
  // serve live data automatically. When demoMode is off and no bots have connected yet,
  // serve a clean empty state so the app works gracefully with 0 bots connected.
  if (stored && !config.forceDemoBots) {
    return {
      source: "live",
      syncedAt: stored.syncedAt,
      hasLiveIngest: true,
      state: stored.state,
    };
  }

  if (!config.demoMode) {
    const empty = createEmptyCommandCenterState();
    return {
      source: "live",
      syncedAt: empty.generatedAt,
      hasLiveIngest: false,
      state: empty,
    };
  }

  const demo = buildDemoCommandCenterState();
  return {
    source: "demo",
    syncedAt: demo.generatedAt,
    hasLiveIngest: Boolean(stored),
    state: demo,
  };
}
