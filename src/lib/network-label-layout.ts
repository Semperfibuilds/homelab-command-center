// SPDX-License-Identifier: MIT
import type { HomelabDevice } from "./types";

export interface NeuralCameraPose {
  fov: number;
  position: [number, number, number];
  target: [number, number, number];
  maxDistance: number;
}

export interface NetworkLabelCandidate {
  id: string;
  name: string;
  subtitle: string;
  connection: HomelabDevice["connection"];
  online: boolean;
  isSelf: boolean;
  latencyMs: number | null;
  rawX: number;
  rawY: number;
  depth: number;
  inFront: boolean;
}

export interface PlacedNetworkLabel {
  id: string;
  displayName: string;
  subtitle: string;
  connection: HomelabDevice["connection"];
  online: boolean;
  isSelf: boolean;
  latencyMs: number | null;
  showLatency: boolean;
  x: number;
  y: number;
  halfW: number;
  halfH: number;
}

export interface NetworkLabelLayoutOptions {
  viewportWidth: number;
  viewportHeight: number;
  selectedDeviceId: string | null;
  coreX: number;
  coreY: number;
  coreRadiusPx: number;
}

const COMPACT_SUFFIX_PATTERN =
  /\s+(Router|Gateway|Laptop|Tablet|Desk|GPU|Workstation|Server|Node)$/i;

/**
 * Produces a concise, readable pill label for narrow viewports while preserving full
 * names on desktop and tablet screens.
 */
export function compactDeviceLabel(name: string, compact: boolean): string {
  const trimmed = name.trim();
  if (!compact || trimmed.length <= 11) {
    return trimmed;
  }

  let shortened = trimmed
    .replace(/^Core\s+/i, "")
    .replace(COMPACT_SUFFIX_PATTERN, "")
    .trim();

  if (shortened.length < 3) {
    shortened = trimmed;
  }
  if (shortened.length > 13) {
    return `${shortened.slice(0, 12).trimEnd()}…`;
  }
  return shortened;
}

/**
 * Computes an aspect-aware 3D camera pose so the entire orbital ring of devices
 * (including outer pedestals and hardware meshes) stays cleanly inside the viewport
 * on phones (360px / 390px), tablets (820px), and desktops without flattening the ring
 * into a cramped strip.
 */
export function computeNeuralCameraPose(
  viewportWidth: number,
  viewportHeight: number,
  maxRingRadius: number = 14.8,
): NeuralCameraPose {
  const safeW = Math.max(viewportWidth, 280);
  const safeH = Math.max(viewportHeight, 260);
  const aspect = safeW / safeH;
  const isCompact = safeW < 640;
  const isPortraitish = aspect < 1.05;

  const fov = isCompact ? 48 : 44;
  const vFovRad = (fov * Math.PI) / 180;
  const vTan = Math.tan(vFovRad / 2);
  const hTan = vTan * Math.max(aspect, 0.55);

  // Higher elevation on compact/portrait viewports opens the orbital ring into a clear
  // 2D ellipse so back pedestals separate cleanly above the Neural Core instead of
  // piling up behind it.
  const elevationDeg = isCompact ? 46 : isPortraitish ? 40 : 28;
  const elevationRad = (elevationDeg * Math.PI) / 180;

  // Ensure the full outer ring fits horizontally (with room for side labels) and vertically
  // (respecting the top toolbar and bottom reset pill).
  const horizontalFill = isCompact ? 0.88 : 0.84;
  const verticalFill = isCompact ? 0.76 : 0.76;

  const distForWidth = maxRingRadius / (hTan * horizontalFill);
  // Vertically, a horizontal ring of radius R projects to height R * sin(elevation)
  // plus vertical pedestal/core clearance (~3.2 units).
  const verticalProjectedRadius = maxRingRadius * Math.sin(elevationRad) + 3.0;
  const distForHeight = verticalProjectedRadius / (vTan * verticalFill);

  const minDistance = isCompact ? 32 : 30;
  const distance = Math.max(minDistance, distForWidth, distForHeight);

  const targetY = isCompact ? 1.15 : 1.4;
  const camY = targetY + distance * Math.sin(elevationRad);
  const camZ = distance * Math.cos(elevationRad);

  return {
    fov,
    position: [0, camY, camZ],
    target: [0, targetY, 0],
    maxDistance: Math.max(64, Math.ceil(distance * 1.45)),
  };
}

interface PlacedBox {
  x: number;
  y: number;
  halfW: number;
  halfH: number;
}

function overlapsBox(
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  box: PlacedBox,
  gapX: number,
  gapY: number,
): boolean {
  return (
    Math.abs(cx - box.x) < halfW + box.halfW + gapX &&
    Math.abs(cy - box.y) < halfH + box.halfH + gapY
  );
}

/**
 * Estimates the rendered pixel half-dimensions of a device label pill so collision
 * checks and edge clamping are accurate even before DOM measurement.
 */
function estimatePillHalfSize(
  displayName: string,
  showLatency: boolean,
  latencyMs: number | null,
  compact: boolean,
): { halfW: number; halfH: number } {
  const charW = compact ? 6.2 : 7.0;
  const latencyText = showLatency && latencyMs !== null ? `${latencyMs.toFixed(1)}ms` : "";
  const textW = displayName.length * charW + (latencyText ? latencyText.length * 6.0 + 8 : 0);
  const chromeW = compact ? 24 : 32; // status dot + gap + horizontal padding + border
  const halfW = Math.ceil((textW + chromeW) / 2);
  const halfH = compact ? 11 : 13;
  return { halfW, halfH };
}

/**
 * Screen-space decluttering and viewport clamping for 3D Neural Core device labels.
 *
 * Guarantees:
 * - Every placed label stays strictly inside the viewport safe bounds (never clipped
 *   by left/right edges, top toolbar, or bottom controls).
 * - No two placed labels overlap each other.
 * - No outer device label overlaps the central Neural Core sphere.
 */
export function layoutNetworkLabels(
  candidates: readonly NetworkLabelCandidate[],
  options: NetworkLabelLayoutOptions,
): PlacedNetworkLabel[] {
  const { viewportWidth: w, viewportHeight: h, selectedDeviceId, coreX, coreY, coreRadiusPx } =
    options;

  if (w <= 0 || h <= 0) return [];

  const compact = w < 640;
  const showLatency = w >= 520;
  const edgePad = compact ? 8 : 12;
  const topSafe = compact ? 54 : 58;
  const bottomSafe = compact ? 44 : 46;
  const gapX = compact ? 5 : 7;
  const gapY = compact ? 4 : 6;

  // Protected keep-out box over the central geodesic core so labels never cover the orb.
  const coreKeepOut: PlacedBox = {
    x: coreX,
    y: coreY,
    halfW: Math.max(compact ? 26 : 36, coreRadiusPx * 0.85),
    halfH: Math.max(compact ? 26 : 36, coreRadiusPx * 0.85),
  };

  // Sort by priority: selected device first, then self/core, then online devices, then closer depth.
  const sorted = [...candidates]
    .filter((c) => c.inFront)
    .sort((a, b) => {
      const score = (c: NetworkLabelCandidate) => {
        let s = 0;
        if (c.id === selectedDeviceId) s += 2000;
        if (c.isSelf) s += 800;
        if (c.online) s += 200;
        // Prefer closer nodes slightly so foreground devices keep prime slots
        s += Math.max(0, 100 - c.depth);
        return s;
      };
      return score(b) - score(a);
    });

  const placedBoxes: PlacedBox[] = [];
  const placed: PlacedNetworkLabel[] = [];

  for (const item of sorted) {
    const displayName = compactDeviceLabel(item.name, compact);
    const { halfW, halfH } = estimatePillHalfSize(
      displayName,
      showLatency,
      item.latencyMs,
      compact,
    );

    const minX = edgePad + halfW;
    const maxX = Math.max(minX, w - edgePad - halfW);
    const minY = topSafe + halfH;
    const maxY = Math.max(minY, h - bottomSafe - halfH);

    // Compute radial unit vector away from the Neural Core center so outer device pills
    // naturally sit on the outside rim of their pedestal instead of crowding inward.
    const vx = item.rawX - coreX;
    const vy = item.rawY - coreY;
    const vLen = Math.hypot(vx, vy) || 1;
    const ux = item.isSelf ? 0 : vx / vLen;
    const uy = item.isSelf ? -1 : vy / vLen;

    // Candidate offsets around the projected anchor, ordered from closest/most natural to farther.
    // For the central core label, prefer right below or above the orb; for outer ring devices,
    // prefer sitting radially outward so the pedestals & glowing rings stay clearly exposed!
    const offsets: [number, number][] = item.isSelf
      ? [
          [0, coreKeepOut.halfH + halfH + 8],
          [0, -(coreKeepOut.halfH + halfH + 8)],
          [0, coreKeepOut.halfH + halfH + 22],
          [-(coreKeepOut.halfW + halfW + 8), 0],
          [coreKeepOut.halfW + halfW + 8, 0],
        ]
      : [
          [ux * 16, uy > 0.25 ? Math.max(30, uy * 34) : uy < -0.1 ? Math.min(-14, uy * 18) : uy * 14],
          [ux * 14, uy > 0.25 ? 36 : -18],
          [ux * 24, uy > 0.25 ? 32 : uy * 20],
          [0, uy > 0.25 ? 34 : -18],
          [ux * 30, uy * 26],
          [-26, uy < 0 ? -18 : 28],
          [26, uy < 0 ? -18 : 28],
          [0, -28],
          [0, 38],
          [ux * 38, uy * 32],
          [-40, -20],
          [40, -20],
          [-40, 26],
          [40, 26],
          [0, -42],
          [0, 46],
          [-56, 0],
          [56, 0],
          [-52, -34],
          [52, -34],
          [-52, 36],
          [52, 36],
        ];

    const anchorX = item.isSelf ? coreX : item.rawX;
    const anchorY = item.isSelf ? coreY : item.rawY;
    const maxTether = compact ? 74 : 96;

    let chosen: { x: number; y: number } | null = null;

    for (const [ox, oy] of offsets) {
      const cx = Math.min(maxX, Math.max(minX, anchorX + ox));
      const cy = Math.min(maxY, Math.max(minY, anchorY + oy));

      if (!item.isSelf && Math.hypot(cx - item.rawX, cy - item.rawY) > maxTether) {
        continue;
      }

      if (overlapsBox(cx, cy, halfW, halfH, coreKeepOut, 3, 3)) {
        continue;
      }

      let collides = false;
      for (const box of placedBoxes) {
        if (overlapsBox(cx, cy, halfW, halfH, box, gapX, gapY)) {
          collides = true;
          break;
        }
      }
      if (!collides) {
        chosen = { x: cx, y: cy };
        break;
      }
    }

    if (chosen) {
      placedBoxes.push({ x: chosen.x, y: chosen.y, halfW, halfH });
      placed.push({
        id: item.id,
        displayName,
        subtitle: item.subtitle,
        connection: item.connection,
        online: item.online,
        isSelf: item.isSelf,
        latencyMs: item.latencyMs,
        showLatency,
        x: chosen.x,
        y: chosen.y,
        halfW,
        halfH,
      });
    }
  }

  return placed;
}
