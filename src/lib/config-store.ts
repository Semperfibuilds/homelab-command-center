// SPDX-License-Identifier: MIT
import path from "node:path";
import { atomicWriteJson, getDataDir, readJsonWithRecovery, withFileLockSync } from "./storage";

export interface LanDeviceConfig {
  id: string;
  name: string;
  ip: string;
  kind: "router" | "gateway" | "server";
  subtitle?: string;
}

export interface RuntimeConfig {
  demoMode: boolean;
  forceDemoBots: boolean;
  ollamaUrl: string;
  lanDevices: LanDeviceConfig[];
  deviceLabels: Record<string, string>;
  workspaceChatUrl: string;
  workspaceDocsUrl: string;
  assistantLaunchUrl: string;
  webhookUrl: string;
  tailscaleTailnet: string;
}

function configFilePath(): string {
  return path.join(getDataDir(), "config.json");
}

function parseBoolEnv(val: string | undefined, fallback: boolean): boolean {
  if (val === undefined || val === "") return fallback;
  return ["1", "true", "yes", "on"].includes(val.trim().toLowerCase());
}

export function getDefaultRuntimeConfig(): RuntimeConfig {
  return {
    demoMode: parseBoolEnv(process.env.DEMO_MODE, true),
    forceDemoBots: false,
    ollamaUrl: process.env.OLLAMA_URL?.trim() || "auto",
    lanDevices: [],
    deviceLabels: {},
    workspaceChatUrl: process.env.WORKSPACE_CHAT_URL?.trim() || "",
    workspaceDocsUrl: process.env.WORKSPACE_DOCS_URL?.trim() || "",
    assistantLaunchUrl: process.env.ASSISTANT_LAUNCH_URL?.trim() || "",
    webhookUrl: "",
    tailscaleTailnet: process.env.TAILSCALE_TAILNET?.trim() || "",
  };
}

export function getRuntimeConfig(): RuntimeConfig {
  const defaults = getDefaultRuntimeConfig();
  const stored = readJsonWithRecovery<Partial<RuntimeConfig>>(configFilePath(), {});
  return {
    ...defaults,
    ...stored,
    lanDevices: Array.isArray(stored.lanDevices) ? stored.lanDevices : defaults.lanDevices,
    deviceLabels:
      stored.deviceLabels && typeof stored.deviceLabels === "object"
        ? stored.deviceLabels
        : defaults.deviceLabels,
  };
}

export function updateRuntimeConfig(patch: Partial<RuntimeConfig>): RuntimeConfig {
  return withFileLockSync(configFilePath(), () => {
    const current = getRuntimeConfig();
    const next: RuntimeConfig = {
      ...current,
      ...patch,
      lanDevices: Array.isArray(patch.lanDevices) ? patch.lanDevices : current.lanDevices,
      deviceLabels:
        patch.deviceLabels && typeof patch.deviceLabels === "object"
          ? patch.deviceLabels
          : current.deviceLabels,
    };
    atomicWriteJson(configFilePath(), next, { privateFile: true, backup: true });
    return next;
  });
}
