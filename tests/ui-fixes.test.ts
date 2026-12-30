import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { filterCommandItems } from "@/lib/command-palette";
import { saveTopologyLayout } from "@/lib/network-store";
import { computeConfirmedThroughputMbps } from "@/lib/speedtest";
import { resolveThemeId, THEME_IDS, THEMES } from "@/lib/themes";

let tmpDir = "";

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hcc-ui-fixes-"));
  process.env.DATA_DIR = tmpDir;
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Regression tests for fixed source bugs (Palette, Themes, Speedtest, 2D Autosave)", () => {
  it("filters command palette items accurately across multi-word queries", () => {
    const items = [
      { id: "1", group: "Devices", label: "Aurora Gateway", sub: "100.64.10.1" },
      { id: "2", group: "Bots", label: "Meridian", sub: "command · working" },
      { id: "3", group: "Themes", label: "Theme: Synthwave", sub: "Switch visual theme" },
    ];
    expect(filterCommandItems(items, "")).toHaveLength(3);
    expect(filterCommandItems(items, "meridian command")).toHaveLength(1);
    expect(filterCommandItems(items, "synthwave")).toHaveLength(1);
    expect(filterCommandItems(items, "nonexistent")).toHaveLength(0);
  });

  it("supports all 8 visual themes cleanly without overriding valid selections", () => {
    expect(THEME_IDS).toHaveLength(8);
    for (const id of THEME_IDS) {
      expect(THEMES[id]).toBeDefined();
      expect(resolveThemeId(id)).toBe(id);
    }
    expect(resolveThemeId("invalid-theme")).toBe("neural");
  });

  it("computes upload Mbps strictly from server-confirmed bytes and rejects zero bytes", () => {
    expect(() => computeConfirmedThroughputMbps(0, 1000)).toThrow();
    expect(() => computeConfirmedThroughputMbps(1_000_000, 0)).toThrow();
    // 10 MB confirmed in 1000ms = 80 Mbps
    expect(computeConfirmedThroughputMbps(10_000_000, 1000)).toBe(80);
  });

  it("eliminates 2D topology autosave ping-pong via canonical equality and revision check", () => {
    const first = saveTopologyLayout({ nodeA: { x: 200, y: 150 } });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.changed).toBe(true);
    const rev1 = first.layout.revision;

    // Identical payload must be a no-op without bumping revision
    const same = saveTopologyLayout({ nodeA: { x: 200, y: 150 } }, rev1);
    expect(same.ok).toBe(true);
    if (!same.ok) return;
    expect(same.changed).toBe(false);
    expect(same.layout.revision).toBe(rev1);

    // Real move bumps revision
    const moved = saveTopologyLayout({ nodeA: { x: 320, y: 210 } }, rev1);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.changed).toBe(true);
    expect(moved.layout.revision).toBe(rev1 + 1);

    // Stale revision rejected with 409
    const stale = saveTopologyLayout({ nodeA: { x: 100, y: 100 } }, rev1);
    expect(stale.ok).toBe(false);
    if (!stale.ok) {
      expect(stale.status).toBe(409);
    }
  });
});
