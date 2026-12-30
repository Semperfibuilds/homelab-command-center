// SPDX-License-Identifier: MIT
import type { CameraPresetId, DivisionId } from "./types";

export const DIVISION_META: Record<
  DivisionId,
  { name: string; short: string; color: string; origin: [number, number, number] }
> = {
  command: {
    name: "Command Hub",
    short: "Hub",
    color: "#f5a524",
    origin: [0, 0, -0.5],
  },
  engineering: {
    name: "Engineering Wing",
    short: "Engineering",
    color: "#3b82f6",
    origin: [-13.8, 0, -8.8],
  },
  operations: {
    name: "Operations Wing",
    short: "Operations",
    color: "#22c55e",
    origin: [13.8, 0, -8.8],
  },
  analytics: {
    name: "Analytics Wing",
    short: "Analytics",
    color: "#a3e635",
    origin: [-13.8, 0, 7.6],
  },
  sentinel: {
    name: "Security Wing",
    short: "Security",
    color: "#a855f7",
    origin: [13.8, 0, 7.6],
  },
  studio: {
    name: "Studio Wing",
    short: "Studio",
    color: "#f43f5e",
    origin: [0, 0, 13.4],
  },
};

export const CAMERA_PRESETS: Record<
  CameraPresetId,
  { label: string; position: [number, number, number]; target: [number, number, number] }
> = {
  overview: { label: "Overview", position: [0, 26.5, 43.5], target: [0, 0, 1.5] },
  command: { label: "Command Hub", position: [6.8, 6.2, 9.6], target: [0, 1.1, -0.5] },
  engineering: { label: "Engineering", position: [-10.2, 7.6, 0.8], target: [-13.8, 0.9, -8.8] },
  operations: { label: "Operations", position: [10.2, 7.6, 0.8], target: [13.8, 0.9, -8.8] },
  analytics: { label: "Analytics", position: [-10.2, 7.6, 17.2], target: [-13.8, 0.9, 7.6] },
  sentinel: { label: "Security", position: [10.2, 7.6, 17.2], target: [13.8, 0.9, 7.6] },
  studio: { label: "Studio", position: [0, 7.8, 23.4], target: [0, 0.9, 13.4] },
};

export function isDivisionId(value: string): value is DivisionId {
  return value in DIVISION_META;
}

export function divisionColor(division: string, fallback = "#94a3b8"): string {
  return isDivisionId(division) ? DIVISION_META[division].color : fallback;
}

export function divisionName(division: string): string {
  return isDivisionId(division) ? DIVISION_META[division].name : division;
}

export function shortBotName(name: string | null | undefined): string {
  if (!name) return "Unknown bot";
  return name.split("·")[0]?.trim() || name;
}
