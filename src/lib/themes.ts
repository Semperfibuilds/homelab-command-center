// SPDX-License-Identifier: MIT
import type { ThemeId } from "./types";

export const THEME_STORAGE_KEY = "hcc-theme";

export const THEME_IDS: readonly ThemeId[] = [
  "neural",
  "sunset",
  "frost",
  "synthwave",
  "terminal",
  "ocean",
  "forest",
  "high-contrast",
] as const;

export const THEMES: Record<ThemeId, { label: string; color: string; isLight?: boolean }> = {
  neural: { label: "Neural Core", color: "#05060f" },
  sunset: { label: "Sunset", color: "#2b1947" },
  frost: { label: "Frost (Light)", color: "#e8eef7", isLight: true },
  synthwave: { label: "Synthwave", color: "#140928" },
  terminal: { label: "Terminal", color: "#06110a" },
  ocean: { label: "Ocean", color: "#071829" },
  forest: { label: "Forest", color: "#0c1d16" },
  "high-contrast": { label: "High Contrast", color: "#000000" },
};

export const DEFAULT_THEME: ThemeId = "neural";

export function isThemeId(value: string | null | undefined): value is ThemeId {
  return Boolean(value && (THEME_IDS as readonly string[]).includes(value));
}

export function resolveThemeId(value: string | null | undefined): ThemeId {
  return isThemeId(value) ? value : DEFAULT_THEME;
}

export function applyThemeToDocument(themeId: ThemeId, persist = true): void {
  if (typeof document === "undefined") return;
  const id = resolveThemeId(themeId);
  document.documentElement.setAttribute("data-theme", id);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEMES[id].color);
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, id);
    } catch {
      // Private browsing may block localStorage
    }
  }
}

export function readSavedTheme(): ThemeId {
  if (typeof window === "undefined") return DEFAULT_THEME;
  try {
    return resolveThemeId(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

export const THEME_BOOT_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)};var t=localStorage.getItem(k);var ok=${JSON.stringify(THEME_IDS)};if(ok.indexOf(t)===-1)t="neural";document.documentElement.setAttribute("data-theme",t);}catch(e){}})();`;
