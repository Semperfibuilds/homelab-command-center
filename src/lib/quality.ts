// SPDX-License-Identifier: MIT
import type { QualityLevel } from "./types";

export type { QualityLevel };

export const QUALITY_STORAGE_KEY = "hcc-3d-quality";

export const QUALITY_LEVELS: readonly QualityLevel[] = ["high", "balanced", "low"] as const;

export function isQualityLevel(value: string | null | undefined): value is QualityLevel {
  return value === "high" || value === "balanced" || value === "low";
}

export function defaultQualityForViewport(width: number): QualityLevel {
  if (typeof navigator !== "undefined") {
    const cores = navigator.hardwareConcurrency || 4;
    if (cores <= 2) return "low";
  }
  return width < 900 ? "balanced" : "high";
}

export function readSavedQuality(viewportWidth = 1280): QualityLevel {
  if (typeof window === "undefined") return defaultQualityForViewport(viewportWidth);
  try {
    const raw = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (isQualityLevel(raw)) return raw;
  } catch {
    // Ignore storage errors
  }
  return defaultQualityForViewport(viewportWidth);
}

export function saveQuality(level: QualityLevel): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(QUALITY_STORAGE_KEY, level);
  } catch {
    // Ignore storage errors
  }
}

export function qualityDpr(level: QualityLevel): [number, number] {
  switch (level) {
    case "high":
      return [1, 2];
    case "balanced":
      return [1, 1.5];
    case "low":
      return [1, 1];
    default: {
      const _exhaustive: never = level;
      return _exhaustive;
    }
  }
}

export function qualityShadowMapSize(level: QualityLevel): number {
  switch (level) {
    case "high":
      return 2048;
    case "balanced":
      return 1024;
    case "low":
      return 512;
    default: {
      const _exhaustive: never = level;
      return _exhaustive;
    }
  }
}
