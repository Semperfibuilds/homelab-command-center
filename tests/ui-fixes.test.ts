import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { filterCommandItems, safeExternalHttpUrl } from "@/lib/command-palette";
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

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("Regression tests for UI findings M-09, M-10, and L-04", () => {
  it("M-09: initializes NeuralCoreCanvas WebGL renderer once and disposes GPU resources cleanly", () => {
    const src = readSrc("src/components/network/NeuralCoreCanvas.tsx");

    const rendererIdx = src.indexOf("new THREE.WebGLRenderer");
    expect(rendererIdx).toBeGreaterThan(-1);
    const effectStart = src.lastIndexOf("useEffect(", rendererIdx);
    expect(effectStart).toBeGreaterThan(-1);
    const nextEffectIdx = src.indexOf("useEffect(", rendererIdx);
    expect(nextEffectIdx).toBeGreaterThan(rendererIdx);

    const mountEffect = src.slice(effectStart, nextEffectIdx);
    const depMatch = mountEffect.match(/\}\s*,\s*\[([^\]]*)\]\s*\);/);
    expect(depMatch).not.toBeNull();
    const deps = (depMatch?.[1] ?? "").trim();
    expect(deps).toBe("");
    expect(deps).not.toContain("devices");
    expect(deps).not.toContain("selectedDeviceId");
    expect(deps).not.toContain("onSelectDevice");
    expect(deps).not.toContain("palette");
    expect(deps).not.toContain("resetTick");

    // Mount cleanup disposes scene geometries, materials, textures, controls, and renderer
    expect(mountEffect).toContain("disposeObject3D(scene)");
    expect(mountEffect).toContain("controls.dispose()");
    expect(mountEffect).toContain("renderer.dispose()");

    // Callbacks and selection live in refs; device meshes and selection update incrementally
    expect(src).toContain("onSelectDeviceRef");
    expect(src).toContain("selectedDeviceIdRef");
    expect(src).toContain("disposeObject3D(ctx.devicesGroup)");
    expect(src).toContain("handleResetCamera");
    expect(src).toContain("textures.add(");
    expect(src).toContain("geometries.add(");
    expect(src).toContain("materials.add(");
  });

  it("M-10: handles fetch errors, HTTP statuses, terminal loading, and mobile roster in CommandCenter", () => {
    const src = readSrc("src/components/CommandCenter.tsx");

    expect(src).toContain("Promise.allSettled(");
    expect(src).toContain("setNetworkError(");
    expect(src).toContain("setBotsError(");
    expect(src).toContain("} finally {");
    expect(src).toContain("setNetworkLoading(false)");
    expect(src).toContain("setBotsLoading(false)");
    expect(src).toContain("!netRes.ok");
    expect(src).toContain("!botRes.ok");
    expect(src).toContain("!setupRes.ok");

    // Dismissible error banner with Retry control
    expect(src).toContain('role="alert"');
    expect(src).toContain("Retry");
    expect(src).toContain('aria-label="Dismiss error"');

    // TerminalView renders without being blocked by !networkState
    const networkBranchIdx = src.indexOf('domain === "network"');
    const terminalIdx = src.indexOf("<TerminalView />", networkBranchIdx);
    const blockedIdx = src.indexOf("!networkState", networkBranchIdx);
    expect(networkBranchIdx).toBeGreaterThan(-1);
    expect(terminalIdx).toBeGreaterThan(networkBranchIdx);
    expect(terminalIdx).toBeLessThan(blockedIdx);

    // Bots roster view branch exists
    expect(src).toMatch(/botsView === "roster"\s*\?\s*\(\s*<RosterPanel \/>/);

    // Logout and demo-mode mutations check response status and handle network failures
    const logoutStart = src.indexOf("async function handleLogout()");
    const demoStart = src.indexOf("async function switchDemoMode()");
    const logoutBody = src.slice(logoutStart, demoStart);
    const demoBody = src.slice(demoStart, src.indexOf("const showBanner"));
    expect(logoutBody).toContain("try {");
    expect(logoutBody).toContain("if (!res.ok)");
    expect(logoutBody).toContain("} catch {");
    expect(demoBody).toContain("try {");
    expect(demoBody).toContain("if (!res.ok)");
    expect(demoBody).toContain("} catch {");
  });

  it("L-04: resets DeviceDrawer state per device id and reports mute failures", () => {
    const src = readSrc("src/components/network/DeviceDrawer.tsx");
    expect(src).toContain("<DeviceDrawerContent key={device.id}");
    expect(src).toContain("if (res.ok)");
    expect(src).toContain("Failed to mute alerts");
  });

  it("L-04: checks res.ok in SetupView toggleDemo and highlights Funnel warning in red", () => {
    const src = readSrc("src/components/SetupView.tsx");
    const toggleStart = src.indexOf("async function toggleDemo(");
    const saveStart = src.indexOf("async function savePreferences(");
    const toggleBody = src.slice(toggleStart, saveStart);

    expect(toggleBody).toContain("const res = await fetch(");
    expect(toggleBody).toContain("if (!res.ok)");
    expect(toggleBody).toContain("setStatusIsError(true)");
    expect(toggleBody).toContain("} catch {");
    expect(toggleBody).toContain("} finally {");

    expect(src).toContain('data?.tailscale.funnelActive ? "text-rose-400" : "text-emerald-300"');
    expect(src).not.toContain('font-medium text-emerald-300">\r\n              {data?.tailscale.funnelActive');
    expect(src).not.toContain('font-medium text-emerald-300">\n              {data?.tailscale.funnelActive');
  });

  it("L-04: checks res.ok and surfaces errors in AlertsView ackNetworkAlert", () => {
    const src = readSrc("src/components/bots/AlertsView.tsx");
    const ackStart = src.indexOf("async function ackNetworkAlert(");
    const ackBody = src.slice(ackStart, src.indexOf("return (", ackStart));

    expect(ackBody).toContain("try {");
    expect(ackBody).toContain("if (!res.ok)");
    expect(ackBody).toContain("setAckError(");
    expect(ackBody).toContain("} catch {");
    expect(src).toContain('role="alert"');
  });

  it("L-04: aligns LoginWall HTML passphrase minLength and placeholder with 12-char requirement", () => {
    const src = readSrc("src/components/LoginWall.tsx");

    expect(src).toContain("minLength={needsBootstrap ? 12 : 1}");
    expect(src).toContain("At least 12 characters");
    expect(src).toContain("minLength={12}");
    expect(src).not.toContain("minLength={needsBootstrap ? 10 : 1}");
    expect(src).not.toContain("minLength={10}");
    expect(src).not.toContain("At least 10 characters");
  });
});

describe("Regression tests for low-severity findings L-02, L-05, L-06, and L-07", () => {
  it("L-02: sets a Content-Security-Policy header with frame-ancestors 'none' and object-src 'none'", () => {
    const src = readSrc("next.config.ts");
    expect(src).toContain("Content-Security-Policy");
    expect(src).toContain("frame-ancestors 'none'");
    expect(src).toContain("object-src 'none'");
    expect(src).toContain("default-src 'self'");
    expect(src).toContain("worker-src 'self' blob:");
    expect(src).toContain("'wasm-unsafe-eval'");
    expect(src).not.toContain("'unsafe-eval'");
  });

  it("L-05: checks git command status/errors in privacy-scan.mjs instead of silently swallowing", () => {
    const src = readSrc("scripts/privacy-scan.mjs");
    expect(src).toContain("spawnSync");
    expect(src).toContain("git-scan-error");
    expect(src).toContain("git history NOT scanned");
    expect(src).toContain("HEAD -n 20 (fallback)");
    expect(src).toContain(".status !== 0");
    expect(src).not.toMatch(/\/\/ Non-git environment or shallow clone without main/);
  });

  it("L-06: guards bash invocations in installers-and-privacy.test.ts when bash is absent", () => {
    const src = readSrc("tests/installers-and-privacy.test.ts");
    expect(src).toContain("isBashAvailable");
    expect(src).toContain("HAS_BASH");
  });

  it("L-07: removes dead verify:browser script and wires workspace URLs, forceDemoBots, and LAN/label summaries", () => {
    const pkg = JSON.parse(readSrc("package.json")) as { scripts?: Record<string, string> };
    expect(pkg.scripts?.["verify:browser"]).toBeUndefined();

    // safeExternalHttpUrl accepts only http/https URLs
    expect(safeExternalHttpUrl("https://docs.example.com/runbooks")).toBe(
      "https://docs.example.com/runbooks",
    );
    expect(safeExternalHttpUrl("http://localhost:8080")).toBe("http://localhost:8080/");
    expect(safeExternalHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalHttpUrl("data:text/html,hi")).toBeNull();
    expect(safeExternalHttpUrl("")).toBeNull();

    const setupSrc = readSrc("src/components/SetupView.tsx");
    expect(setupSrc).toContain("forceDemoBots");
    expect(setupSrc).toContain("workspaceChatUrl");
    expect(setupSrc).toContain("workspaceDocsUrl");
    expect(setupSrc).toContain("lanDevices");
    expect(setupSrc).toContain("deviceLabels");

    const topBarSrc = readSrc("src/components/TopBar.tsx");
    expect(topBarSrc).toContain("safeExternalHttpUrl");
    expect(topBarSrc).toContain('rel="noopener noreferrer"');
    expect(topBarSrc).toContain("workspaceChatUrl");
    expect(topBarSrc).toContain("workspaceDocsUrl");

    const paletteSrc = readSrc("src/components/CommandPalette.tsx");
    expect(paletteSrc).toContain("safeExternalHttpUrl");
    expect(paletteSrc).toContain("workspaceChatUrl");
    expect(paletteSrc).toContain("workspaceDocsUrl");
    expect(paletteSrc).toContain("noopener,noreferrer");
  });
});
