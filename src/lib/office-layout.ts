// SPDX-License-Identifier: MIT
import { DIVISION_META, isDivisionId } from "./divisions";
import type { Bot, Division } from "./types";

export type DeskStyle = "walnut" | "executive_l" | "standing" | "white" | "metal";
export type ChairStyle = "executive" | "mesh" | "white_task";
export type SectorArrangement =
  | "executive_hub"
  | "studio_pods"
  | "ops_cluster"
  | "walnut_nook"
  | "soc_pod"
  | "loft_studio";

export interface SectorLayout {
  id: string;
  name: string;
  color: string;
  leadSlug: string | null;
  origin: [number, number, number];
  width: number;
  depth: number;
  botIds: string[];
  arrangement: SectorArrangement;
  rugStyle: "interlocking" | "jute" | "moss" | "carpet";
}

export interface WorkstationLayout {
  botId: string;
  slug: string;
  sectorId: string;
  isLead: boolean;
  desk: [number, number, number];
  chair: [number, number, number];
  facing: number;
  deskStyle: DeskStyle;
  chairStyle: ChairStyle;
  clutterSeed: number;
}

export interface LayoutBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ObstacleBox {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  kind: "wall" | "desk" | "furniture" | "column";
}

export type PoiKind = "lounge_seat" | "conference_seat" | "coffee" | "lounge" | "conference" | "window" | "social";

export interface OfficePoi {
  id: string;
  kind: PoiKind;
  position: [number, number, number];
  facing: number;
  groupId?: string;
  seatHeight?: number;
}

export interface ConferenceRoomLayout {
  origin: [number, number, number];
  width: number;
  depth: number;
  door: {
    x: number;
    z: number;
    width: number;
    side: "south";
  };
}

export interface OfficeLayout {
  sectors: SectorLayout[];
  workstations: WorkstationLayout[];
  bounds: LayoutBounds;
  deskBounds: LayoutBounds;
  conferenceRoom: ConferenceRoomLayout;
  lounge: { origin: [number, number, number]; width: number; depth: number };
  coffeeBar: { origin: [number, number, number]; width: number; depth: number };
  meetingRooms: { origin: [number, number, number]; width: number; depth: number }[];
  obstacles: ObstacleBox[];
  pointsOfInterest: OfficePoi[];
  camera: Record<
    string,
    { label: string; position: [number, number, number]; target: [number, number, number] }
  >;
}

export interface BuildOfficeLayoutOptions {
  portrait?: boolean;
}

export const SKYLINE_PANORAMA = {
  desktopSrc: "/office/skyline/manhattan-360-8192.jpg",
  phoneSrc: "/office/skyline/manhattan-360-4096.jpg",
  desktopWidth: 8192,
  desktopHeight: 4096,
  phoneWidth: 4096,
  phoneHeight: 2048,
  // Midtown cluster including the Chrysler Building sits at u = 0.27 from the left edge;
  // sunset glow sits around u = 0.90. Actual photographic band covers +15.9° to -36.3°.
  heroU: 0.27,
  sunsetU: 0.9,
  photographedMinDeg: -36.3,
  photographedMaxDeg: 15.9,
  attribution: {
    title: "360 view from ESB",
    author: "Benjamin W.",
    sourceLabel: "Wikimedia Commons",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:360%E6%99%AF%E8%A7%82%E8%87%AA%E5%B8%9D%E5%9B%BD%E5%A4%A7%E5%8E%A6360view_from_ESB_-_panoramio.jpg",
    license: "CC BY-SA 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
    modifiedNote:
      "Modified from the original panorama (overlap removed, vertical drift corrected, seam blended, resized, and sky/ground extended); derivative remains under CC BY-SA 3.0.",
  },
} as const;

// Double-height 360° Manhattan glass penthouse ceiling tuned so the ceiling soffit, floor,
// and camera pitch limits hide the non-photographed gradient fill above +15.9° and below -36.3°.
export const OFFICE_CEILING_HEIGHT = 9.8;
export const OFFICE_SOFFIT_HEIGHT = 0.54;
export const OFFICE_SILL_HEIGHT = 0.18;
export const WALL_HIDE_MARGIN = 1.8;

export const CAMERA_ORBIT = {
  minAzimuth: -Infinity,
  maxAzimuth: Infinity,
  minPolar: 0.74,
  maxPolar: 1.4,
  maxPolarPhone: 1.35,
} as const;

export const OVERVIEW_FOV = {
  desktop: 50,
  phone: 56,
} as const;

export function overviewFov(phone: boolean): number {
  return phone ? OVERVIEW_FOV.phone : OVERVIEW_FOV.desktop;
}

export function selectSkylinePanoramaSrc({
  phone,
  maxTextureSize = 8192,
}: {
  phone: boolean;
  maxTextureSize?: number;
}): string {
  if (phone || maxTextureSize < 8192) {
    return SKYLINE_PANORAMA.phoneSrc;
  }
  return SKYLINE_PANORAMA.desktopSrc;
}

// On an inward-facing Three.js SphereGeometry with scale=[-1, 1, 1] (unmirrored),
// UV u=0.75 faces North (-Z) before rotation. Rotating around Y by 2*pi*(heroU - 0.75)
// aligns heroU directly to North (-Z) with u increasing left-to-right.
export function skylineSphereRotationY(heroU: number = SKYLINE_PANORAMA.heroU): number {
  return Math.PI * 2 * (heroU - 0.75);
}

export interface WallVisibility {
  north: boolean;
  south: boolean;
  west: boolean;
  east: boolean;
  nwCorner: boolean;
  neCorner: boolean;
  swCorner: boolean;
  seCorner: boolean;
}

export function computeWallVisibility(
  bounds: LayoutBounds,
  camPos: [number, number, number],
  margin: number = WALL_HIDE_MARGIN,
): WallVisibility {
  const [cx, , cz] = camPos;
  const north = cz - bounds.minZ >= margin;
  const south = bounds.maxZ - cz >= margin;
  const west = cx - bounds.minX >= margin;
  const east = bounds.maxX - cx >= margin;
  const cornerMargin = margin + 1.4;
  const nwClear = Math.hypot(cx - bounds.minX, cz - bounds.minZ) >= cornerMargin;
  const neClear = Math.hypot(cx - bounds.maxX, cz - bounds.minZ) >= cornerMargin;
  const swClear = Math.hypot(cx - bounds.minX, cz - bounds.maxZ) >= cornerMargin;
  const seClear = Math.hypot(cx - bounds.maxX, cz - bounds.maxZ) >= cornerMargin;
  return {
    north,
    south,
    west,
    east,
    nwCorner: (north || west) && nwClear,
    neCorner: (north || east) && neClear,
    swCorner: (south || west) && swClear,
    seCorner: (south || east) && seClear,
  };
}

export function farWallElevationRangeDeg(
  bounds: LayoutBounds,
  camPos: [number, number, number],
  ceilingHeight: number = OFFICE_CEILING_HEIGHT,
): { minDeg: number; maxDeg: number } {
  const [cx, cy, cz] = camPos;
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  const dx = centerX - cx;
  const dz = centerZ - cz;
  const distToCenter = Math.hypot(dx, dz) || 1;
  const ux = dx / distToCenter;
  const uz = dz / distToCenter;

  const tx = ux > 1e-6 ? (bounds.maxX - cx) / ux : ux < -1e-6 ? (bounds.minX - cx) / ux : Infinity;
  const tz = uz > 1e-6 ? (bounds.maxZ - cz) / uz : uz < -1e-6 ? (bounds.minZ - cz) / uz : Infinity;
  const farDist = Math.min(tx, tz);
  const topY = ceilingHeight - OFFICE_SOFFIT_HEIGHT;
  const bottomY = OFFICE_SILL_HEIGHT;

  return {
    minDeg: (Math.atan2(bottomY - cy, farDist) * 180) / Math.PI,
    maxDeg: (Math.atan2(topY - cy, farDist) * 180) / Math.PI,
  };
}

const KNOWN_ORDER = ["command", "engineering", "operations", "analytics", "sentinel", "studio"];
export const CHAIR_LOCAL_Z = 0.56;

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function hashColor(id: string): string {
  const hue = hashString(id) % 360;
  return `hsl(${hue} 72% 58%)`;
}

function sectorName(id: string, divisions: Division[]): string {
  const match = divisions.find((division) => division.id === id);
  if (match?.name) return match.name;
  if (isDivisionId(id)) return DIVISION_META[id].name;
  return id.replaceAll("-", " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function sectorColor(id: string, divisions: Division[], bots: Bot[]): string {
  const match = divisions.find((division) => division.id === id);
  if (match?.color) return match.color;
  if (isDivisionId(id)) return DIVISION_META[id].color;
  return bots.find((bot) => bot.division === id)?.color || hashColor(id);
}

function sectorLead(id: string, divisions: Division[]): string | null {
  return divisions.find((division) => division.id === id)?.lead ?? null;
}

function orderedSectorIds(bots: Bot[], divisions: Division[]): string[] {
  const ids = new Set<string>();
  for (const division of divisions) ids.add(division.id);
  for (const bot of bots) ids.add(bot.division || "unassigned");
  const known = KNOWN_ORDER.filter((id) => ids.has(id));
  const extra = [...ids].filter((id) => !KNOWN_ORDER.includes(id)).sort();
  return [...known, ...extra];
}

interface ZoneSlotSpec {
  origin: [number, number, number];
  minWidth: number;
  minDepth: number;
  arrangement: SectorArrangement;
  rugStyle: SectorLayout["rugStyle"];
}

// Desktop / landscape penthouse floor plan: spacious 3-column architectural layout
const DESKTOP_ZONE_SLOTS: Record<string, ZoneSlotSpec> = {
  command: {
    origin: [0.0, 0, 0.2],
    minWidth: 7.0,
    minDepth: 6.2,
    arrangement: "executive_hub",
    rugStyle: "interlocking",
  },
  engineering: {
    origin: [-8.2, 0, -7.2],
    minWidth: 8.2,
    minDepth: 7.6,
    arrangement: "studio_pods",
    rugStyle: "carpet",
  },
  operations: {
    origin: [8.2, 0, -7.4],
    minWidth: 7.2,
    minDepth: 6.6,
    arrangement: "ops_cluster",
    rugStyle: "carpet",
  },
  analytics: {
    origin: [-8.4, 0, 0.8],
    minWidth: 6.0,
    minDepth: 5.4,
    arrangement: "walnut_nook",
    rugStyle: "jute",
  },
  sentinel: {
    origin: [8.4, 0, 0.6],
    minWidth: 6.2,
    minDepth: 5.6,
    arrangement: "soc_pod",
    rugStyle: "carpet",
  },
  studio: {
    origin: [7.8, 0, 7.6],
    minWidth: 7.0,
    minDepth: 5.8,
    arrangement: "loft_studio",
    rugStyle: "moss",
  },
};

// Portrait / phone penthouse floor plan: deeper 2-column architectural layout so all wings
// and shared spaces fit across a portrait screen and fill the view from skyline to bottom bar.
const PORTRAIT_ZONE_SLOTS: Record<string, ZoneSlotSpec> = {
  operations: {
    origin: [4.2, 0, -9.2],
    minWidth: 6.4,
    minDepth: 5.8,
    arrangement: "ops_cluster",
    rugStyle: "carpet",
  },
  engineering: {
    origin: [-4.2, 0, -2.0],
    minWidth: 7.4,
    minDepth: 7.2,
    arrangement: "studio_pods",
    rugStyle: "carpet",
  },
  command: {
    origin: [4.1, 0, -2.2],
    minWidth: 6.4,
    minDepth: 6.0,
    arrangement: "executive_hub",
    rugStyle: "interlocking",
  },
  analytics: {
    origin: [-5.1, 0, 4.3],
    minWidth: 5.0,
    minDepth: 4.6,
    arrangement: "walnut_nook",
    rugStyle: "jute",
  },
  sentinel: {
    origin: [5.0, 0, 4.1],
    minWidth: 5.2,
    minDepth: 4.8,
    arrangement: "soc_pod",
    rugStyle: "carpet",
  },
  studio: {
    origin: [3.6, 0, 9.8],
    minWidth: 6.2,
    minDepth: 5.4,
    arrangement: "loft_studio",
    rugStyle: "moss",
  },
};

function deskChairFromFacing(
  deskX: number,
  deskZ: number,
  facing: number,
): [number, number, number] {
  return [
    deskX + Math.sin(facing) * CHAIR_LOCAL_Z,
    0,
    deskZ + Math.cos(facing) * CHAIR_LOCAL_Z,
  ];
}

function deskStyleForArrangement(
  arrangement: SectorArrangement,
  isLead: boolean,
  index: number,
): { deskStyle: DeskStyle; chairStyle: ChairStyle } {
  switch (arrangement) {
    case "executive_hub":
      return {
        deskStyle: isLead ? "executive_l" : index % 2 === 0 ? "walnut" : "standing",
        chairStyle: isLead ? "executive" : index % 2 === 0 ? "executive" : "mesh",
      };
    case "studio_pods":
      return {
        deskStyle: isLead ? "executive_l" : index % 3 === 0 ? "standing" : index % 3 === 1 ? "white" : "walnut",
        chairStyle: index % 2 === 0 ? "mesh" : "white_task",
      };
    case "ops_cluster":
      return {
        deskStyle: isLead ? "executive_l" : index % 2 === 0 ? "standing" : "metal",
        chairStyle: "mesh",
      };
    case "walnut_nook":
      return {
        deskStyle: isLead ? "executive_l" : "walnut",
        chairStyle: "executive",
      };
    case "soc_pod":
      return {
        deskStyle: isLead ? "standing" : "metal",
        chairStyle: "mesh",
      };
    case "loft_studio":
      return {
        deskStyle: index % 2 === 0 ? "white" : "walnut",
        chairStyle: index % 2 === 0 ? "white_task" : "executive",
      };
    default: {
      const exhaustive: never = arrangement;
      return exhaustive;
    }
  }
}

type DeskPreset = readonly [number, number, number]; // [relX, relZ, facingRad]

function placeSectorWorkstations(
  sectorId: string,
  members: Bot[],
  leadSlug: string | null,
  origin: [number, number, number],
  arrangement: SectorArrangement,
  portrait: boolean,
): { stations: WorkstationLayout[]; width: number; depth: number } {
  const [ox, , oz] = origin;
  const stations: WorkstationLayout[] = [];

  if (members.length === 0) {
    return { stations, width: 5.0, depth: 4.2 };
  }

  let minX = ox;
  let maxX = ox;
  let minZ = oz;
  let maxZ = oz;

  const pushStation = (bot: Bot, idx: number, deskX: number, deskZ: number, facing: number) => {
    const isLead = Boolean(leadSlug && bot.slug === leadSlug);
    const { deskStyle, chairStyle } = deskStyleForArrangement(arrangement, isLead, idx);
    const chair = deskChairFromFacing(deskX, deskZ, facing);
    stations.push({
      botId: bot.id,
      slug: bot.slug,
      sectorId,
      isLead,
      desk: [deskX, 0, deskZ],
      chair,
      facing,
      deskStyle,
      chairStyle,
      clutterSeed: hashString(bot.id),
    });
    minX = Math.min(minX, deskX - 1.0, chair[0] - 0.6);
    maxX = Math.max(maxX, deskX + 1.0, chair[0] + 0.6);
    minZ = Math.min(minZ, deskZ - 0.95, chair[2] - 0.6);
    maxZ = Math.max(maxZ, deskZ + 0.95, chair[2] + 0.6);
  };

  // Helper that places bots along organic curated presets first, then smoothly spills any
  // extra bots into alternating east/west studio clusters without falling back to rigid rows.
  const applyPresets = (presets: DeskPreset[]) => {
    members.forEach((bot, idx) => {
      if (idx < presets.length) {
        const [rx, rz, facing] = presets[idx]!;
        pushStation(bot, idx, ox + rx, oz + rz, facing);
      } else {
        const overflow = idx - presets.length;
        const side = overflow % 2 === 0 ? -1 : 1;
        const tier = Math.floor(overflow / 2);
        const rx = side * 1.9;
        const rz = 2.6 + tier * 1.75;
        const facing = side < 0 ? -Math.PI / 2 + 0.18 : Math.PI / 2 - 0.18;
        pushStation(bot, idx, ox + rx, oz + rz, facing);
      }
    });
  };

  switch (arrangement) {
    case "executive_hub": {
      // Flagship organic executive suite: angled L-desk corner lead + opposing east/west
      // walnut bays + angled south studio partner desks (zero classroom rows!)
      const sx = portrait ? 0.88 : 1.0;
      const presets: DeskPreset[] = [
        [-1.35 * sx, -1.65, Math.PI - 0.28],     // Lead L-desk angled SE
        [1.45 * sx, -1.55, Math.PI + 0.32],      // Senior partner angled SW
        [-1.95 * sx, 0.25, -Math.PI / 2 + 0.12], // West wing desk facing inward East
        [1.95 * sx, 0.15, Math.PI / 2 - 0.12],   // East wing desk facing inward West
        [-0.95 * sx, 1.85, 0.26],                // South-west desk angled NE
        [1.15 * sx, 1.78, -0.24],                // South-east desk angled NW
      ];
      applyPresets(presets);
      break;
    }

    case "studio_pods": {
      // Creative Product Studio: 3 distinct asymmetrical islands — a 4-seat pinwheel in NW,
      // an angled 3-seat design arc in NE, and a 4-seat staggered east-west studio pair in South!
      const sx = portrait ? 0.86 : 1.0;
      const sz = portrait ? 0.92 : 1.0;
      const presets: DeskPreset[] = [
        // NW Pinwheel cluster (4 distinct 90° rotated orientations around a shared studio hub)
        [-2.35 * sx, -2.05 * sz, Math.PI],
        [-0.65 * sx, -2.15 * sz, Math.PI / 2],
        [-2.45 * sx, -0.45 * sz, -Math.PI / 2],
        [-0.75 * sx, -0.35 * sz, 0],
        // NE Angled creative triad facing shared studio collaboration zone
        [1.35 * sx, -2.25 * sz, Math.PI + 0.22],
        [2.65 * sx, -1.05 * sz, Math.PI / 2 - 0.25],
        [1.35 * sx, -0.15 * sz, -0.28],
        // South staggered east-west studio bench + solo standing pod
        [-2.25 * sx, 1.65 * sz, -Math.PI / 2 + 0.16],
        [-0.55 * sx, 1.85 * sz, Math.PI / 2 - 0.16],
        [1.15 * sx, 1.75 * sz, 0.18],
        [2.55 * sx, 1.45 * sz, Math.PI / 2 + 0.28],
      ];
      applyPresets(presets);
      break;
    }

    case "ops_cluster": {
      // Operations Command Wing: open chevron / U-bay facing inward toward the floor
      const sx = portrait ? 0.88 : 1.0;
      const presets: DeskPreset[] = [
        [0.0, -1.85, Math.PI],                     // Lead at apex facing south
        [-1.85 * sx, -0.85, -Math.PI / 2 + 0.28],  // West angled leg
        [1.85 * sx, -0.75, Math.PI / 2 - 0.28],    // East angled leg
        [-1.55 * sx, 1.15, -Math.PI / 2 - 0.2],    // SW wing angled NE
        [1.45 * sx, 1.25, Math.PI / 2 + 0.22],     // SE wing angled NW
        [0.0, 1.85, 0],
      ];
      applyPresets(presets);
      break;
    }

    case "walnut_nook": {
      // Cozy Finance Walnut Nook: angled executive horseshoe around a warm jute rug
      const sx = portrait ? 0.82 : 1.0;
      const presets: DeskPreset[] = [
        [-1.25 * sx, -1.05, Math.PI - 0.36],
        [1.25 * sx, -0.95, Math.PI + 0.36],
        [-0.15 * sx, 1.05, 0.16],
        [1.45 * sx, 1.0, Math.PI / 2 - 0.22],
      ];
      applyPresets(presets);
      break;
    }

    case "soc_pod": {
      // Security Operations Center: radial angled 4-station command arc facing inward
      const sx = portrait ? 0.84 : 1.0;
      const presets: DeskPreset[] = [
        [-1.35 * sx, -1.15, -Math.PI / 2 + 0.42],
        [1.35 * sx, -1.15, Math.PI / 2 - 0.42],
        [-1.35 * sx, 1.05, -Math.PI / 2 - 0.38],
        [1.35 * sx, 1.05, Math.PI / 2 + 0.38],
        [0.0, -1.85, Math.PI],
      ];
      applyPresets(presets);
      break;
    }

    case "loft_studio": {
      // Personal Wing Loft Studio: residential-style mixed orientations — window-facing solo,
      // angled collaboration pair, and perpendicular side desks
      const sx = portrait ? 0.84 : 1.0;
      const presets: DeskPreset[] = [
        [-1.65 * sx, -1.35, Math.PI - 0.22],
        [0.35 * sx, -1.45, Math.PI + 0.18],
        [1.95 * sx, -0.35, Math.PI / 2 - 0.15],
        [-1.85 * sx, 0.55, -Math.PI / 2 + 0.18],
        [-0.15 * sx, 1.35, -0.2],
        [1.65 * sx, 1.35, 0.32],
      ];
      applyPresets(presets);
      break;
    }

    default: {
      const exhaustive: never = arrangement;
      void exhaustive;
    }
  }

  return {
    stations,
    width: Math.max(4.6, maxX - minX + 0.9),
    depth: Math.max(4.0, maxZ - minZ + 0.9),
  };
}

export function buildOfficeLayout(
  bots: Bot[],
  divisions: Division[] = [],
  options: BuildOfficeLayoutOptions = {},
): OfficeLayout {
  const portrait = Boolean(options.portrait);
  const slotMap = portrait ? PORTRAIT_ZONE_SLOTS : DESKTOP_ZONE_SLOTS;
  const sectorIds = orderedSectorIds(bots, divisions);
  const grouped = new Map<string, Bot[]>();
  for (const id of sectorIds) grouped.set(id, []);
  for (const bot of bots) {
    const id = bot.division || "unassigned";
    const list = grouped.get(id) ?? [];
    list.push(bot);
    grouped.set(id, list);
  }

  const sectors: SectorLayout[] = [];
  const workstations: WorkstationLayout[] = [];
  const obstacles: ObstacleBox[] = [];

  let extraIndex = 0;

  for (const id of sectorIds) {
    const members = [...(grouped.get(id) ?? [])];
    const leadSlug = sectorLead(id, divisions);
    members.sort((left, right) => {
      if (leadSlug && left.slug === leadSlug) return -1;
      if (leadSlug && right.slug === leadSlug) return 1;
      return left.name.localeCompare(right.name);
    });

    const known = slotMap[id];
    const slot: ZoneSlotSpec =
      known ??
      (() => {
        const idx = extraIndex++;
        const sideX = idx % 2 === 0 ? (portrait ? -4.5 : -8.5) : portrait ? 4.5 : 8.5;
        const rowZ = -13.5 - Math.floor(idx / 2) * 5.4;
        return {
          origin: [sideX, 0, rowZ],
          minWidth: 5.4,
          minDepth: 4.4,
          arrangement: "studio_pods",
          rugStyle: "carpet",
        };
      })();

    const placed = placeSectorWorkstations(
      id,
      members,
      leadSlug,
      slot.origin,
      slot.arrangement,
      portrait,
    );

    const width = Math.max(slot.minWidth, placed.width);
    const depth = Math.max(slot.minDepth, placed.depth);

    sectors.push({
      id,
      name: sectorName(id, divisions),
      color: sectorColor(id, divisions, bots),
      leadSlug,
      origin: slot.origin,
      width,
      depth,
      botIds: members.map((bot) => bot.id),
      arrangement: slot.arrangement,
      rugStyle: slot.rugStyle,
    });

    for (const station of placed.stations) {
      workstations.push(station);
      const cos = Math.abs(Math.cos(station.facing));
      const sin = Math.abs(Math.sin(station.facing));
      const halfW = 0.74 * cos + 0.4 * sin;
      const halfD = 0.4 * cos + 0.74 * sin;
      obstacles.push({
        id: `desk-${station.botId}`,
        minX: station.desk[0] - halfW,
        maxX: station.desk[0] + halfW,
        minZ: station.desk[2] - halfD,
        maxZ: station.desk[2] + halfD,
        kind: "desk",
      });
    }
  }

  // Shared Architectural Zones (placed cleanly for both portrait & desktop!)
  const conferenceRoom: ConferenceRoomLayout = portrait
    ? {
        origin: [-4.0, 0, -9.2],
        width: 6.0,
        depth: 5.4,
        door: {
          x: -4.0,
          z: -9.2 + 5.4 / 2,
          width: 1.7,
          side: "south",
        },
      }
    : {
        origin: [0.0, 0, -7.8],
        width: 6.6,
        depth: 5.8,
        door: {
          x: 0.0,
          z: -7.8 + 5.8 / 2,
          width: 1.7,
          side: "south",
        },
      };

  const lounge = portrait
    ? {
        origin: [-3.8, 0, 9.8] as [number, number, number],
        width: 6.4,
        depth: 5.2,
      }
    : {
        origin: [-8.0, 0, 7.6] as [number, number, number],
        width: 7.0,
        depth: 5.6,
      };

  const coffeeBar = portrait
    ? {
        origin: [-0.1, 0, 4.1] as [number, number, number],
        width: 4.8,
        depth: 4.4,
      }
    : {
        origin: [-0.2, 0, 7.6] as [number, number, number],
        width: 6.0,
        depth: 5.0,
      };

  // Conference room glass walls (split south wall around the open doorway!)
  const crMinX = conferenceRoom.origin[0] - conferenceRoom.width / 2;
  const crMaxX = conferenceRoom.origin[0] + conferenceRoom.width / 2;
  const crMinZ = conferenceRoom.origin[2] - conferenceRoom.depth / 2;
  const crMaxZ = conferenceRoom.origin[2] + conferenceRoom.depth / 2;
  const doorHalf = conferenceRoom.door.width / 2;
  const wallT = 0.14;

  obstacles.push(
    { id: "cr-wall-n", minX: crMinX, maxX: crMaxX, minZ: crMinZ - wallT, maxZ: crMinZ + wallT, kind: "wall" },
    { id: "cr-wall-w", minX: crMinX - wallT, maxX: crMinX + wallT, minZ: crMinZ, maxZ: crMaxZ, kind: "wall" },
    { id: "cr-wall-e", minX: crMaxX - wallT, maxX: crMaxX + wallT, minZ: crMinZ, maxZ: crMaxZ, kind: "wall" },
    {
      id: "cr-wall-s-left",
      minX: crMinX,
      maxX: conferenceRoom.door.x - doorHalf,
      minZ: crMaxZ - wallT,
      maxZ: crMaxZ + wallT,
      kind: "wall",
    },
    {
      id: "cr-wall-s-right",
      minX: conferenceRoom.door.x + doorHalf,
      maxX: crMaxX,
      minZ: crMaxZ - wallT,
      maxZ: crMaxZ + wallT,
      kind: "wall",
    },
    {
      id: "cr-table",
      minX: conferenceRoom.origin[0] - 1.65,
      maxX: conferenceRoom.origin[0] + 1.65,
      minZ: conferenceRoom.origin[2] - 0.65,
      maxZ: conferenceRoom.origin[2] + 0.65,
      kind: "furniture",
    },
    // Lounge sofas & coffee table
    {
      id: "lounge-sofa-cognac",
      minX: lounge.origin[0] - 1.12,
      maxX: lounge.origin[0] + 1.12,
      minZ: lounge.origin[2] + 1.25,
      maxZ: lounge.origin[2] + 2.25,
      kind: "furniture",
    },
    {
      id: "lounge-sofa-charcoal",
      minX: lounge.origin[0] - 2.55,
      maxX: lounge.origin[0] - 1.55,
      minZ: lounge.origin[2] - 0.9,
      maxZ: lounge.origin[2] + 0.9,
      kind: "furniture",
    },
    {
      id: "lounge-coffee-table",
      minX: lounge.origin[0] - 0.68,
      maxX: lounge.origin[0] + 0.68,
      minZ: lounge.origin[2] - 0.62,
      maxZ: lounge.origin[2] + 0.62,
      kind: "furniture",
    },
    // Coffee bar built-in pantry backwall & cabinetry (along the North edge, facing South)
    {
      id: "coffee-backwall",
      minX: coffeeBar.origin[0] - Math.min(3.92, coffeeBar.width - 0.68) / 2 - 0.1,
      maxX: coffeeBar.origin[0] + Math.min(3.92, coffeeBar.width - 0.68) / 2 + 0.1,
      minZ: coffeeBar.origin[2] - coffeeBar.depth / 2 + 0.08,
      maxZ: coffeeBar.origin[2] - coffeeBar.depth / 2 + 1.0,
      kind: "furniture",
    },
    // Coffee bar walnut & marble bistro island + tucked south stools
    {
      id: "coffee-island",
      minX: coffeeBar.origin[0] - 0.15 - Math.min(2.44, coffeeBar.width * 0.48) / 2 - 0.12,
      maxX: coffeeBar.origin[0] - 0.15 + Math.min(2.44, coffeeBar.width * 0.48) / 2 + 0.12,
      minZ: coffeeBar.origin[2] + coffeeBar.depth / 2 - 1.96,
      maxZ: coffeeBar.origin[2] + coffeeBar.depth / 2 - 0.72,
      kind: "furniture",
    },
  );

  // Curated Points of Interest for idle / non-working bots
  const pointsOfInterest: OfficePoi[] = [
    // Lounge seats
    {
      id: "lounge-seat-cognac-l",
      kind: "lounge_seat",
      position: [lounge.origin[0] - 0.52, 0, lounge.origin[2] + 1.62],
      facing: Math.PI,
      groupId: "lounge-group",
      seatHeight: 0.44,
    },
    {
      id: "lounge-seat-cognac-r",
      kind: "lounge_seat",
      position: [lounge.origin[0] + 0.52, 0, lounge.origin[2] + 1.62],
      facing: Math.PI,
      groupId: "lounge-group",
      seatHeight: 0.44,
    },
    {
      id: "lounge-seat-charcoal-n",
      kind: "lounge_seat",
      position: [lounge.origin[0] - 1.92, 0, lounge.origin[2] - 0.34],
      facing: Math.PI / 2,
      groupId: "lounge-group",
      seatHeight: 0.44,
    },
    {
      id: "lounge-seat-charcoal-s",
      kind: "lounge_seat",
      position: [lounge.origin[0] - 1.92, 0, lounge.origin[2] + 0.42],
      facing: Math.PI / 2,
      groupId: "lounge-group",
      seatHeight: 0.44,
    },
    // Lounge standing chat spots
    {
      id: "lounge-chat-1",
      kind: "lounge",
      position: [lounge.origin[0] + 1.65, 0, lounge.origin[2] - 0.3],
      facing: -Math.PI * 0.65,
      groupId: "lounge-stand",
    },
    {
      id: "lounge-chat-2",
      kind: "lounge",
      position: [lounge.origin[0] + 1.75, 0, lounge.origin[2] + 0.7],
      facing: -Math.PI * 0.4,
      groupId: "lounge-stand",
    },
    // Coffee bar spots (aligned around the north-facing espresso backbar & south marble island)
    {
      id: "coffee-bar-1",
      kind: "coffee",
      position: [coffeeBar.origin[0] - 1.05, 0, coffeeBar.origin[2] - coffeeBar.depth / 2 + 1.92],
      facing: Math.PI,
      groupId: "coffee-chat",
    },
    {
      id: "coffee-bar-2",
      kind: "coffee",
      position: [coffeeBar.origin[0] + 0.05, 0, coffeeBar.origin[2] - coffeeBar.depth / 2 + 1.92],
      facing: Math.PI,
      groupId: "coffee-chat",
    },
    {
      id: "coffee-bar-3",
      kind: "coffee",
      position: [coffeeBar.origin[0] + 1.18, 0, coffeeBar.origin[2] - coffeeBar.depth / 2 + 1.92],
      facing: Math.PI,
      groupId: "coffee-chat",
    },
    {
      id: "coffee-island-1",
      kind: "coffee",
      position: [coffeeBar.origin[0] - 1.0, 0, coffeeBar.origin[2] + coffeeBar.depth / 2 + 0.15],
      facing: Math.PI,
      groupId: "coffee-island",
    },
    {
      id: "coffee-island-2",
      kind: "coffee",
      position: [coffeeBar.origin[0] + 0.65, 0, coffeeBar.origin[2] + coffeeBar.depth / 2 + 0.15],
      facing: Math.PI,
      groupId: "coffee-island",
    },
    // Conference room seats & standing spots (all inside glass walls -> doorway routing)
    {
      id: "conf-seat-n1",
      kind: "conference_seat",
      position: [conferenceRoom.origin[0] - 0.95, 0, conferenceRoom.origin[2] - 1.02],
      facing: 0,
      groupId: "conf-meeting",
      seatHeight: 0.46,
    },
    {
      id: "conf-seat-n2",
      kind: "conference_seat",
      position: [conferenceRoom.origin[0] + 0.0, 0, conferenceRoom.origin[2] - 1.02],
      facing: 0,
      groupId: "conf-meeting",
      seatHeight: 0.46,
    },
    {
      id: "conf-seat-n3",
      kind: "conference_seat",
      position: [conferenceRoom.origin[0] + 0.95, 0, conferenceRoom.origin[2] - 1.02],
      facing: 0,
      groupId: "conf-meeting",
      seatHeight: 0.46,
    },
    {
      id: "conf-seat-s1",
      kind: "conference_seat",
      position: [conferenceRoom.origin[0] - 0.9, 0, conferenceRoom.origin[2] + 1.02],
      facing: Math.PI,
      groupId: "conf-meeting",
      seatHeight: 0.46,
    },
    {
      id: "conf-stand-1",
      kind: "conference",
      position: [conferenceRoom.origin[0] + 2.2, 0, conferenceRoom.origin[2] - 0.2],
      facing: -Math.PI / 2,
      groupId: "conf-meeting",
    },
    {
      id: "conf-stand-2",
      kind: "conference",
      position: [conferenceRoom.origin[0] - 2.2, 0, conferenceRoom.origin[2] + 0.3],
      facing: Math.PI / 2,
      groupId: "conf-meeting",
    },
    // Scenic Manhattan window promenade spots
    ...(portrait
      ? ([
          { id: "win-north-w", kind: "window", position: [-1.2, 0, -13.0], facing: Math.PI, groupId: "win-n" },
          { id: "win-north-e", kind: "window", position: [0.4, 0, -13.0], facing: Math.PI, groupId: "win-n" },
          { id: "win-west-1", kind: "window", position: [-9.2, 0, -5.5], facing: -Math.PI / 2, groupId: "win-w" },
          { id: "win-west-2", kind: "window", position: [-9.2, 0, 1.8], facing: -Math.PI / 2, groupId: "win-w2" },
          { id: "win-east-1", kind: "window", position: [9.2, 0, -5.5], facing: Math.PI / 2, groupId: "win-e" },
          { id: "win-east-2", kind: "window", position: [9.2, 0, 1.8], facing: Math.PI / 2, groupId: "win-e2" },
          { id: "social-mid-1", kind: "social", position: [-0.2, 0, -5.6], facing: 0.4, groupId: "hall-n" },
          { id: "social-mid-2", kind: "social", position: [0.6, 0, -4.9], facing: -2.6, groupId: "hall-n" },
          { id: "social-mid-3", kind: "social", position: [-0.3, 0, 0.8], facing: 0.5, groupId: "hall-c" },
          { id: "social-mid-4", kind: "social", position: [0.5, 0, 1.4], facing: -2.5, groupId: "hall-c" },
          { id: "social-south-1", kind: "social", position: [-0.4, 0, 7.6], facing: 0.5, groupId: "hall-s" },
          { id: "social-south-2", kind: "social", position: [0.4, 0, 8.2], facing: -2.5, groupId: "hall-s" },
        ] satisfies OfficePoi[])
      : ([
          { id: "win-north-w", kind: "window", position: [-5.6, 0, -12.2], facing: Math.PI, groupId: "win-nw" },
          { id: "win-north-w2", kind: "window", position: [-4.5, 0, -12.2], facing: Math.PI * 0.88, groupId: "win-nw" },
          { id: "win-north-e", kind: "window", position: [5.4, 0, -12.2], facing: Math.PI, groupId: "win-ne" },
          { id: "win-north-e2", kind: "window", position: [6.5, 0, -12.2], facing: -Math.PI * 0.88, groupId: "win-ne" },
          { id: "win-west-1", kind: "window", position: [-12.6, 0, -3.5], facing: -Math.PI / 2, groupId: "win-w" },
          { id: "win-west-2", kind: "window", position: [-12.6, 0, 4.0], facing: -Math.PI / 2, groupId: "win-w2" },
          { id: "win-east-1", kind: "window", position: [12.6, 0, -3.5], facing: Math.PI / 2, groupId: "win-e" },
          { id: "win-east-2", kind: "window", position: [12.6, 0, 4.0], facing: Math.PI / 2, groupId: "win-e2" },
          { id: "social-mid-w1", kind: "social", position: [-4.4, 0, -3.2], facing: 0.4, groupId: "hall-w" },
          { id: "social-mid-w2", kind: "social", position: [-3.8, 0, -2.3], facing: -2.6, groupId: "hall-w" },
          { id: "social-mid-e1", kind: "social", position: [4.4, 0, -3.1], facing: -0.5, groupId: "hall-e" },
          { id: "social-mid-e2", kind: "social", position: [3.9, 0, -2.1], facing: 2.5, groupId: "hall-e" },
          { id: "social-south-w1", kind: "social", position: [-4.2, 0, 4.0], facing: 0.6, groupId: "hall-sw" },
          { id: "social-south-w2", kind: "social", position: [-3.5, 0, 4.6], facing: -2.4, groupId: "hall-sw" },
          { id: "social-south-e1", kind: "social", position: [4.0, 0, 4.1], facing: -0.6, groupId: "hall-se" },
          { id: "social-south-e2", kind: "social", position: [3.3, 0, 4.7], facing: 2.4, groupId: "hall-se" },
        ] satisfies OfficePoi[])),
  ];

  // Compute tight content bounds across all sectors + shared zones
  const allBoxes = [
    ...sectors.map((s) => ({
      minX: s.origin[0] - s.width / 2,
      maxX: s.origin[0] + s.width / 2,
      minZ: s.origin[2] - s.depth / 2,
      maxZ: s.origin[2] + s.depth / 2,
    })),
    {
      minX: crMinX,
      maxX: crMaxX,
      minZ: crMinZ,
      maxZ: crMaxZ,
    },
    {
      minX: lounge.origin[0] - lounge.width / 2,
      maxX: lounge.origin[0] + lounge.width / 2,
      minZ: lounge.origin[2] - lounge.depth / 2,
      maxZ: lounge.origin[2] + lounge.depth / 2,
    },
    {
      minX: coffeeBar.origin[0] - coffeeBar.width / 2,
      maxX: coffeeBar.origin[0] + coffeeBar.width / 2,
      minZ: coffeeBar.origin[2] - coffeeBar.depth / 2,
      maxZ: coffeeBar.origin[2] + coffeeBar.depth / 2,
    },
  ];

  const deskMinX = Math.min(...allBoxes.map((b) => b.minX), portrait ? -7.6 : -11.5);
  const deskMaxX = Math.max(...allBoxes.map((b) => b.maxX), portrait ? 7.6 : 11.5);
  const deskMinZ = Math.min(...allBoxes.map((b) => b.minZ), portrait ? -11.8 : -10.8);
  const deskMaxZ = Math.max(...allBoxes.map((b) => b.maxZ), portrait ? 12.0 : 10.4);
  const deskBounds: LayoutBounds = {
    minX: deskMinX,
    maxX: deskMaxX,
    minZ: deskMinZ,
    maxZ: deskMaxZ,
  };

  const cx = (deskMinX + deskMaxX) / 2;
  const cz = (deskMinZ + deskMaxZ) / 2;
  const coreHalfW = (deskMaxX - deskMinX) / 2;
  const coreHalfD = (deskMaxZ - deskMinZ) / 2;

  // Tighter, realistic penthouse floor plate: generous enough for a scenic window promenade
  // without vast barren wood expanses around the south edge or corners.
  const perimeterPad = portrait ? 2.8 : 3.2;
  const halfSpan = Math.max(coreHalfW + perimeterPad, coreHalfD + perimeterPad, 15.2);
  const bounds: LayoutBounds = {
    minX: cx - halfSpan,
    maxX: cx + halfSpan,
    minZ: cz - halfSpan,
    maxZ: cz + halfSpan,
  };

  const meetingRooms: OfficeLayout["meetingRooms"] = [
    {
      origin: conferenceRoom.origin,
      width: conferenceRoom.width,
      depth: conferenceRoom.depth,
    },
  ];

  const camera: OfficeLayout["camera"] = {
    overview: {
      label: "Overview",
      position: [cx, 6.8, cz + Math.max(13.8, halfSpan - 0.8)],
      target: [cx, 1.5, cz],
    },
    conference: {
      label: "Conference Room",
      position: [conferenceRoom.origin[0] + 1.6, 3.5, conferenceRoom.origin[2] + 6.0],
      target: [conferenceRoom.origin[0], 1.15, conferenceRoom.origin[2]],
    },
    lounge: {
      label: "Lounge",
      position: [lounge.origin[0] + 4.4, 3.4, lounge.origin[2] - 4.2],
      target: [lounge.origin[0], 1.0, lounge.origin[2] + 0.3],
    },
    coffee: {
      label: "Coffee Bar",
      position: [coffeeBar.origin[0] - 2.65, 2.7, coffeeBar.origin[2] + 4.15],
      target: [coffeeBar.origin[0] + 0.12, 1.05, coffeeBar.origin[2] - 0.55],
    },
  };

  const sectorPresetPolar = Math.min(CAMERA_ORBIT.maxPolarPhone - 0.05, 1.28);

  for (const sector of sectors) {
    const onRightHalf = sector.origin[0] > cx + 1.5;
    const onLeftHalf = sector.origin[0] < cx - 1.5;
    const xOffset = onRightHalf ? -sector.width * 0.4 : onLeftHalf ? sector.width * 0.4 : 0.4;
    const camX = Math.max(
      bounds.minX + 2.0,
      Math.min(bounds.maxX - 2.0, sector.origin[0] + xOffset),
    );
    const camZ = Math.max(
      bounds.minZ + 2.0,
      Math.min(bounds.maxZ - 2.0, sector.origin[2] + sector.depth * 0.78 + 1.3),
    );
    const targetX = sector.origin[0];
    const targetY = 1.05;
    const targetZ = sector.origin[2] - 0.15;
    const horizDist = Math.hypot(camX - targetX, camZ - targetZ);
    const minCamY = targetY + horizDist / Math.tan(sectorPresetPolar);
    const camY = Math.min(OFFICE_CEILING_HEIGHT - 1.4, Math.max(3.2, minCamY));
    camera[sector.id] = {
      label: sector.name,
      position: [camX, camY, camZ],
      target: [targetX, targetY, targetZ],
    };
  }

  return {
    sectors,
    workstations,
    bounds,
    deskBounds,
    conferenceRoom,
    lounge,
    coffeeBar,
    meetingRooms,
    obstacles,
    pointsOfInterest,
    camera,
  };
}

export function officeSectorNav(
  bots: Bot[],
  divisions: Division[] = [],
): { id: string; name: string }[] {
  return buildOfficeLayout(bots, divisions).sectors.map((sector) => ({
    id: sector.id,
    name: sector.name,
  }));
}

export function workstationByBotId(
  layout: OfficeLayout,
): Record<string, WorkstationLayout> {
  return Object.fromEntries(layout.workstations.map((station) => [station.botId, station]));
}

export function botPositionsFromLayout(
  layout: OfficeLayout,
): Record<string, [number, number, number]> {
  return Object.fromEntries(layout.workstations.map((station) => [station.botId, station.chair]));
}

export function maxOrbitDistance(layout: OfficeLayout, phone: boolean): number {
  const halfSpan = (layout.bounds.maxX - layout.bounds.minX) / 2;
  return phone ? halfSpan + 9.0 : halfSpan + 3.5;
}

export function fitOverviewCamera(
  layout: OfficeLayout,
  aspect: number,
  phone: boolean,
): { position: [number, number, number]; target: [number, number, number] } {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const halfSpan = (maxX - minX) / 2;

  const contentHalfW = Math.max(
    (layout.deskBounds.maxX - layout.deskBounds.minX) * 0.5,
    7.2,
  );
  const frontOffset = Math.max(layout.deskBounds.maxZ - cz, 6.0);

  const safeAspect = Math.max(aspect, 0.45);
  const vFov = (overviewFov(phone) * Math.PI) / 180;
  const vTan = Math.tan(vFov / 2);
  const hTan = vTan * safeAspect;

  if (phone) {
    // Portrait phone & portrait tablet overview: pull the camera close enough to the
    // south furnished edge that desks, lounge, and walking bots fill the view right down
    // to the bottom edge without an empty foreground wood strip, while keeping the
    // Manhattan skyline framing the top windows.
    const targetZ = cz - 0.55;
    const targetY = 0.92;
    const neededDist = frontOffset * 0.16 + (contentHalfW * 0.86) / hTan;
    const minCamZ = layout.deskBounds.maxZ + 2.8;
    const maxCamZ = layout.deskBounds.maxZ + 4.8;
    const camZ = Math.max(minCamZ, Math.min(maxCamZ, cz + neededDist));
    const height = OFFICE_CEILING_HEIGHT - 1.35; // 8.45m — crisp elevated perspective under ceiling
    return {
      position: [cx, height, camZ],
      target: [cx, targetY, targetZ],
    };
  }

  const margin = 1.03;
  const neededDist = frontOffset * 0.5 + (contentHalfW * margin) / hTan;
  const maxDist = halfSpan - 0.65;
  const minDist = Math.min(13.2, maxDist);
  const orbitDist = Math.max(minDist, Math.min(maxDist, neededDist));
  const targetY = 1.5;
  const maxPolar = CAMERA_ORBIT.maxPolar - 0.02;
  const minHeightForPolar = targetY + orbitDist / Math.tan(maxPolar);
  const height = Math.min(
    OFFICE_CEILING_HEIGHT - 1.25,
    Math.max(7.2, minHeightForPolar),
  );

  return {
    position: [cx, height, cz + orbitDist],
    target: [cx, targetY, cz],
  };
}
