import { describe, expect, it } from "vitest";
import {
  compactDeviceLabel,
  computeNeuralCameraPose,
  layoutNetworkLabels,
  type NetworkLabelCandidate,
} from "../src/lib/network-label-layout";

describe("compactDeviceLabel", () => {
  it("shortens verbose homelab names on compact viewports without clipping", () => {
    expect(compactDeviceLabel("Core Wi-Fi 7 Router", true)).toBe("Wi-Fi 7");
    expect(compactDeviceLabel("Fiber ONT Gateway", true)).toBe("Fiber ONT");
    expect(compactDeviceLabel("Kestrel Laptop", true)).toBe("Kestrel");
    expect(compactDeviceLabel("Northstar Desk", true)).toBe("Northstar");
    expect(compactDeviceLabel("Slate Tablet", true)).toBe("Slate");
    expect(compactDeviceLabel("Aurora Core", true)).toBe("Aurora Core");
  });

  it("preserves full names on wide viewports", () => {
    expect(compactDeviceLabel("Core Wi-Fi 7 Router", false)).toBe("Core Wi-Fi 7 Router");
    expect(compactDeviceLabel("Northstar Desk", false)).toBe("Northstar Desk");
  });
});

describe("computeNeuralCameraPose", () => {
  it("uses higher elevation and sufficient distance to fit the full ring on phones and Android", () => {
    const androidPose = computeNeuralCameraPose(336, 440, 14.8);
    const phonePose = computeNeuralCameraPose(366, 500, 14.8);
    const desktopPose = computeNeuralCameraPose(1080, 780, 14.8);

    // Compact viewports get higher camera elevation so the orbital ring opens vertically
    const androidElev = Math.atan2(
      androidPose.position[1] - androidPose.target[1],
      androidPose.position[2],
    );
    const desktopElev = Math.atan2(
      desktopPose.position[1] - desktopPose.target[1],
      desktopPose.position[2],
    );
    expect(androidElev).toBeGreaterThan(desktopElev + 0.15);

    // Full ring fits horizontally inside Android (336px) and iPhone (366px) stages
    for (const [pose, w, h] of [
      [androidPose, 336, 440],
      [phonePose, 366, 500],
      [desktopPose, 1080, 780],
    ] as const) {
      const dist = Math.hypot(
        pose.position[1] - pose.target[1],
        pose.position[2] - pose.target[2],
      );
      const hTan = Math.tan(((pose.fov * Math.PI) / 180) / 2) * (w / h);
      const visibleHalfW = dist * hTan;
      expect(visibleHalfW).toBeGreaterThan(14.8);
      expect(pose.maxDistance).toBeGreaterThan(dist);
    }
  });
});

describe("layoutNetworkLabels", () => {
  function buildRingCandidates(w: number, h: number): NetworkLabelCandidate[] {
    const cx = w / 2;
    const cy = h / 2;
    const rx = w * 0.42;
    const ry = h * 0.28;
    const names = [
      "Fiber ONT Gateway",
      "Core Wi-Fi 7 Router",
      "Kestrel Laptop",
      "Northstar Desk",
      "Field Phone",
      "Slate Tablet",
      "Solstice GPU",
      "Vault NAS",
      "Pi Sentinel",
    ];
    const items: NetworkLabelCandidate[] = [
      {
        id: "self",
        name: "Aurora Core",
        subtitle: "100.64.10.1",
        connection: "direct",
        online: true,
        isSelf: true,
        latencyMs: 0.4,
        rawX: cx,
        rawY: cy - 18,
        depth: 42,
        inFront: true,
      },
    ];
    names.forEach((name, idx) => {
      const ang = (idx / names.length) * Math.PI * 2 - Math.PI / 2;
      items.push({
        id: `dev-${idx}`,
        name,
        subtitle: `100.64.10.${idx + 2}`,
        connection: idx % 3 === 0 ? "relay" : "direct",
        online: idx !== 5,
        isSelf: false,
        latencyMs: idx === 5 ? null : 1.5 + idx * 0.4,
        rawX: cx + Math.cos(ang) * rx,
        rawY: cy + Math.sin(ang) * ry,
        depth: 42 + Math.sin(ang) * 12,
        inFront: true,
      });
    });
    return items;
  }

  for (const [label, w, h] of [
    ["Android 360px", 336, 440],
    ["Phone 390px", 366, 500],
    ["Tablet 820px", 796, 760],
  ] as const) {
    it(`keeps all placed labels inside viewport with zero overlaps and clear core on ${label}`, () => {
      const candidates = buildRingCandidates(w, h);
      const coreX = w / 2;
      const coreY = h / 2;
      const coreRadiusPx = w < 640 ? 32 : 46;

      const placed = layoutNetworkLabels(candidates, {
        viewportWidth: w,
        viewportHeight: h,
        selectedDeviceId: null,
        coreX,
        coreY,
        coreRadiusPx,
      });

      // Most or all devices should place cleanly
      expect(placed.length).toBeGreaterThanOrEqual(8);

      for (const lbl of placed) {
        // Strictly inside horizontal & vertical bounds (no edge clipping)
        expect(lbl.x - lbl.halfW).toBeGreaterThanOrEqual(6);
        expect(lbl.x + lbl.halfW).toBeLessThanOrEqual(w - 6);
        expect(lbl.y - lbl.halfH).toBeGreaterThanOrEqual(48);
        expect(lbl.y + lbl.halfH).toBeLessThanOrEqual(h - 38);

        // Does not overlap central Neural Core keep-out box
        const coreHalf = Math.max(w < 640 ? 26 : 36, coreRadiusPx * 0.85);
        const overlapsCore =
          Math.abs(lbl.x - coreX) < lbl.halfW + coreHalf &&
          Math.abs(lbl.y - coreY) < lbl.halfH + coreHalf;
        expect(overlapsCore).toBe(false);
      }

      // Zero pairwise overlaps between any two placed labels
      for (let i = 0; i < placed.length; i += 1) {
        for (let j = i + 1; j < placed.length; j += 1) {
          const a = placed[i]!;
          const b = placed[j]!;
          const overlaps =
            Math.abs(a.x - b.x) < a.halfW + b.halfW &&
            Math.abs(a.y - b.y) < a.halfH + b.halfH;
          expect(overlaps).toBe(false);
        }
      }
    });
  }
});
