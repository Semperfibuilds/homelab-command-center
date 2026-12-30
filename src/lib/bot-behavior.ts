// SPDX-License-Identifier: MIT
import type { OfficeLayout, OfficePoi, WorkstationLayout } from "./office-layout";
import { findNavPath, isPointWalkable, type NavGrid, type Vec2 } from "./office-navigation";
import type { Bot } from "./types";

export type BotBehaviorClass = "work_desk" | "comm_desk" | "roam" | "still";

export type BotAnimClip =
  | "Sitting_Idle_Loop"
  | "Sitting_Talking_Loop"
  | "Walk_Loop"
  | "Idle_Loop"
  | "Idle_Talking_Loop"
  | "Interact";

export type BotSimMode =
  | "desk_working"
  | "desk_talking"
  | "desk_resting"
  | "desk_still"
  | "walking"
  | "poi_standing"
  | "poi_chatting"
  | "poi_interacting"
  | "poi_seated";

export interface BotSimState {
  botId: string;
  behaviorClass: BotBehaviorClass;
  mode: BotSimMode;
  x: number;
  z: number;
  yaw: number;
  targetYaw: number;
  path: Vec2[];
  waypointIndex: number;
  targetPoiId: string | null;
  dwellTimer: number;
  walkSpeed: number;
  clip: BotAnimClip;
  rngState: number;
  layoutSignature: string;
  stuckTimer?: number;
}

function computeLayoutSignature(layout: OfficeLayout): string {
  return layout.workstations
    .map((w) => `${w.botId}:${w.desk[0].toFixed(2)},${w.desk[2].toFixed(2)},${w.facing.toFixed(2)}`)
    .join("|");
}

/**
 * Maps a bot's live status to its behavioral class on the office floor:
 * - "working"            -> work_desk (seated at own desk facing screen)
 * - "communicating"      -> comm_desk (seated at own desk in active conversation)
 * - "paused" / "offline" -> still     (seated and still at desk, dimmed)
 * - "idle" / "waiting_on_human" / other -> roam (distributed across desks, sofas, and walking POIs)
 */
export function classifyBotStatus(status: string | null | undefined): BotBehaviorClass {
  const normalized = (status ?? "idle").trim().toLowerCase();
  switch (normalized) {
    case "working":
      return "work_desk";
    case "communicating":
      return "comm_desk";
    case "paused":
    case "offline":
    case "stopped":
      return "still";
    case "idle":
    case "waiting_on_human":
    default:
      return "roam";
  }
}

function hashId(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function nextRand(state: BotSimState): number {
  let x = state.rngState || 1;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.rngState = x >>> 0;
  return state.rngState / 0xffffffff;
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function stepAngleToward(current: number, target: number, maxStep: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxStep) return target;
  return normalizeAngle(current + Math.sign(diff) * maxStep);
}

/**
 * Facing angle (radians around Y) for a robot seated at its workstation.
 * Robot bind pose faces +Z. Station desk is at local z=0, chair at +CHAIR_LOCAL_Z.
 * Rotating by station.facing + Math.PI points the robot's +Z toward the desk/monitor.
 */
export function deskSeatedYaw(station: WorkstationLayout): number {
  return normalizeAngle(station.facing + Math.PI);
}

function pickAvailablePoi(
  state: BotSimState,
  pois: OfficePoi[],
  occupiedPoiIds: Set<string>,
  preferKinds?: OfficePoi["kind"][],
): OfficePoi | null {
  const candidates = pois.filter(
    (p) =>
      !occupiedPoiIds.has(p.id) &&
      p.id !== state.targetPoiId &&
      (!preferKinds || preferKinds.includes(p.kind)),
  );
  const pool =
    candidates.length > 0
      ? candidates
      : pois.filter((p) => !occupiedPoiIds.has(p.id));
  if (pool.length === 0) return null;
  const idx = Math.floor(nextRand(state) * pool.length);
  return pool[idx] ?? pool[0] ?? null;
}

export function createInitialBotSimState(
  bot: Bot,
  station: WorkstationLayout,
  layout: OfficeLayout,
  navGrid: NavGrid,
  occupiedPoiIds: Set<string>,
): BotSimState {
  const behaviorClass = classifyBotStatus(bot.status);
  const seed = hashId(bot.id);
  const deskYaw = deskSeatedYaw(station);
  const [chairX, , chairZ] = station.chair;

  const base: BotSimState = {
    botId: bot.id,
    behaviorClass,
    mode: "desk_working",
    x: chairX,
    z: chairZ,
    yaw: deskYaw,
    targetYaw: deskYaw,
    path: [],
    waypointIndex: 0,
    targetPoiId: null,
    dwellTimer: 6 + (seed % 14),
    walkSpeed: 0.92 + ((seed % 100) / 100) * 0.28,
    clip: "Sitting_Idle_Loop",
    rngState: seed,
    layoutSignature: computeLayoutSignature(layout),
  };

  if (behaviorClass === "work_desk") {
    base.mode = "desk_working";
    base.clip = "Sitting_Idle_Loop";
    return base;
  }

  if (behaviorClass === "comm_desk") {
    base.mode = "desk_talking";
    base.clip = "Sitting_Talking_Loop";
    return base;
  }

  if (behaviorClass === "still") {
    base.mode = "desk_still";
    base.clip = "Sitting_Idle_Loop";
    return base;
  }

  // Non-working ("roam") bots: spread realistically across the floor on load!
  // ~26% rest seated at own desk, ~20% relax seated on lounge sofas / conference chairs,
  // ~54% are out on the floor walking or chatting at POIs.
  const bucket = (seed % 100) / 100;
  if (bucket < 0.26) {
    base.mode = "desk_resting";
    base.clip = "Sitting_Idle_Loop";
    base.dwellTimer = 10 + (seed % 20);
    return base;
  }

  if (bucket < 0.46) {
    const seatPoi = pickAvailablePoi(base, layout.pointsOfInterest, occupiedPoiIds, [
      "lounge_seat",
      "conference_seat",
    ]);
    if (seatPoi) {
      occupiedPoiIds.add(seatPoi.id);
      base.targetPoiId = seatPoi.id;
      base.x = seatPoi.position[0];
      base.z = seatPoi.position[2];
      base.yaw = seatPoi.facing;
      base.targetYaw = seatPoi.facing;
      base.mode = "poi_seated";
      base.clip = seed % 3 === 0 ? "Sitting_Talking_Loop" : "Sitting_Idle_Loop";
      base.dwellTimer = 14 + (seed % 22);
      return base;
    }
  }

  // Start either at a standing/chat POI or already mid-walk toward one so the floor feels immediately alive
  const standPoi = pickAvailablePoi(base, layout.pointsOfInterest, occupiedPoiIds, [
    "coffee",
    "lounge",
    "conference",
    "window",
    "social",
  ]);
  if (standPoi) {
    occupiedPoiIds.add(standPoi.id);
    base.targetPoiId = standPoi.id;
    const startWalking = seed % 2 === 0;
    if (startWalking) {
      const path = findNavPath(navGrid, [chairX, chairZ], [standPoi.position[0], standPoi.position[2]]);
      if (path.length >= 2) {
        // Place bot at a staggered point along its initial path so walking stays continuously visible
        const frac = 0.12 + ((seed % 32) / 100);
        const midIdx = Math.min(path.length - 2, Math.max(0, Math.floor(path.length * frac)));
        const cur = path[midIdx]!;
        const nxt = path[midIdx + 1]!;
        base.x = cur[0];
        base.z = cur[1];
        base.yaw = Math.atan2(nxt[0] - cur[0], nxt[1] - cur[1]);
        base.targetYaw = base.yaw;
        base.path = path;
        base.waypointIndex = midIdx + 1;
        base.mode = "walking";
        base.clip = "Walk_Loop";
        return base;
      }
    }
    base.x = standPoi.position[0];
    base.z = standPoi.position[2];
    base.yaw = standPoi.facing;
    base.targetYaw = standPoi.facing;
    base.mode = standPoi.kind === "coffee" ? "poi_interacting" : "poi_standing";
    base.clip = standPoi.kind === "coffee" ? "Interact" : "Idle_Loop";
    base.dwellTimer = 2.5 + (seed % 13);
    return base;
  }

  return base;
}

/**
 * Synchronizes the persistent simulation map with fresh fleet state (e.g., on 60s poll).
 * Preserves live positions, paths, and timers for bots whose behavior class did not change
 * so bots NEVER slide or pop back to start on data refresh.
 */
export function syncBotSimulation(
  simMap: Map<string, BotSimState>,
  bots: Bot[],
  stationsByBotId: Record<string, WorkstationLayout>,
  layout: OfficeLayout,
  navGrid: NavGrid,
): void {
  const activeIds = new Set(bots.map((b) => b.id));
  for (const id of simMap.keys()) {
    if (!activeIds.has(id)) simMap.delete(id);
  }

  const occupiedPoiIds = new Set<string>();
  for (const state of simMap.values()) {
    if (state.targetPoiId) occupiedPoiIds.add(state.targetPoiId);
  }

  const layoutSig = computeLayoutSignature(layout);
  const poiById = new Map<string, OfficePoi>();
  for (const poi of layout.pointsOfInterest) poiById.set(poi.id, poi);

  for (const bot of bots) {
    const station = stationsByBotId[bot.id];
    if (!station) continue;

    const existing = simMap.get(bot.id);
    if (!existing) {
      const created = createInitialBotSimState(bot, station, layout, navGrid, occupiedPoiIds);
      created.layoutSignature = layoutSig;
      simMap.set(bot.id, created);
      continue;
    }

    const layoutChanged = existing.layoutSignature !== layoutSig;
    existing.layoutSignature = layoutSig;

    const nextClass = classifyBotStatus(bot.status);
    if (existing.behaviorClass === nextClass) {
      if (layoutChanged) {
        // Roster/division/lead changes can relocate workstations; keep seated bots on their
        // updated chair and re-route walking bots from their current position around new obstacles.
        const isAtDesk =
          existing.mode === "desk_working" ||
          existing.mode === "desk_talking" ||
          existing.mode === "desk_still" ||
          existing.mode === "desk_resting";
        if (isAtDesk) {
          existing.x = station.chair[0];
          existing.z = station.chair[2];
          existing.yaw = deskSeatedYaw(station);
          existing.targetYaw = existing.yaw;
        } else if (existing.mode === "walking") {
          const poi = existing.targetPoiId ? poiById.get(existing.targetPoiId) : undefined;
          const dest: Vec2 = poi
            ? [poi.position[0], poi.position[2]]
            : [station.chair[0], station.chair[2]];
          existing.path = findNavPath(navGrid, [existing.x, existing.z], dest);
          existing.waypointIndex = 0;
        }
      }
      // Status class unchanged: keep walking/chatting/resting smoothly without popping!
      continue;
    }

    // Behavior class changed! Transition smoothly instead of teleporting.
    existing.behaviorClass = nextClass;
    if (nextClass === "work_desk" || nextClass === "comm_desk" || nextClass === "still") {
      if (existing.targetPoiId) {
        occupiedPoiIds.delete(existing.targetPoiId);
        existing.targetPoiId = null;
      }
      const distToDesk = Math.hypot(
        existing.x - station.chair[0],
        existing.z - station.chair[2],
      );
      if (distToDesk < 0.35) {
        existing.x = station.chair[0];
        existing.z = station.chair[2];
        existing.targetYaw = deskSeatedYaw(station);
        existing.path = [];
        existing.waypointIndex = 0;
        existing.mode =
          nextClass === "work_desk"
            ? "desk_working"
            : nextClass === "comm_desk"
              ? "desk_talking"
              : "desk_still";
        existing.clip =
          nextClass === "comm_desk" ? "Sitting_Talking_Loop" : "Sitting_Idle_Loop";
      } else {
        // Walk back to desk smoothly!
        existing.path = findNavPath(
          navGrid,
          [existing.x, existing.z],
          [station.chair[0], station.chair[2]],
        );
        existing.waypointIndex = 0;
        existing.mode = "walking";
        existing.clip = "Walk_Loop";
      }
    } else {
      // Became "roam": finish short dwell then head out
      existing.dwellTimer = Math.min(existing.dwellTimer, 2.5);
    }
  }
}

const AVOID_RANGE = 1.45;
const MIN_BOT_SEPARATION = 0.72;
const HARD_BOT_SEPARATION = 0.62;

/**
 * Advances all bots by `dt` seconds (clamped to avoid huge jumps on tab switch).
 */
export function stepBotSimulation(
  simMap: Map<string, BotSimState>,
  stationsByBotId: Record<string, WorkstationLayout>,
  layout: OfficeLayout,
  navGrid: NavGrid,
  rawDt: number,
): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.12);
  if (dt <= 0) return;

  const poiById = new Map<string, OfficePoi>();
  for (const poi of layout.pointsOfInterest) poiById.set(poi.id, poi);

  const occupiedPoiIds = new Set<string>();
  for (const state of simMap.values()) {
    if (state.targetPoiId) occupiedPoiIds.add(state.targetPoiId);
  }

  const allStates = [...simMap.values()];

  for (const state of allStates) {
    const station = stationsByBotId[state.botId];
    if (!station) continue;

    if (state.mode === "walking") {
      const wp = state.path[state.waypointIndex];
      if (!wp) {
        arriveAtDestination(state, station, poiById);
        continue;
      }

      const dx = wp[0] - state.x;
      const dz = wp[1] - state.z;
      const dist = Math.hypot(dx, dz);
      const step = state.walkSpeed * dt;

      if (dist <= step + 0.08 && state.waypointIndex < state.path.length - 1) {
        state.waypointIndex += 1;
      }

      const activeWp = state.path[state.waypointIndex] ?? wp;
      const adx = activeWp[0] - state.x;
      const adz = activeWp[1] - state.z;
      const adist = Math.hypot(adx, adz);

      if (adist <= step + 0.04 && state.waypointIndex >= state.path.length - 1) {
        state.x = activeWp[0];
        state.z = activeWp[1];
        state.stuckTimer = 0;
        arriveAtDestination(state, station, poiById);
        continue;
      }

      const dirX = adist > 1e-4 ? adx / adist : 0;
      const dirZ = adist > 1e-4 ? adz / adist : 0;

      // Local collision avoidance: steer smoothly around approaching & nearby bots
      // with right-hand-rule sidestepping so walkers never clip through each other.
      let avoidX = 0;
      let avoidZ = 0;
      let blockedAhead = false;

      for (const other of allStates) {
        if (other.botId === state.botId) continue;
        const rx = state.x - other.x;
        const rz = state.z - other.z;
        const d = Math.hypot(rx, rz);
        if (d > AVOID_RANGE) continue;

        const safeD = Math.max(d, 0.001);
        const nx = rx / safeD;
        const nz = rz / safeD;

        // Gentle radial separation when close; primarily deflect laterally so oncoming bots
        // pass smoothly right-shoulder-to-right-shoulder instead of stalling head-on.
        const toOtherX = -nx;
        const toOtherZ = -nz;
        const aheadDot = dirX * toOtherX + dirZ * toOtherZ;

        if (d < MIN_BOT_SEPARATION + 0.3) {
          const t = 1 - d / (MIN_BOT_SEPARATION + 0.3);
          const radialWeight = (other.mode === "walking" ? 1.15 : 0.95) * t * t;
          // Project out excess backward braking when approaching head-on so lateral passing wins
          const backDot = nx * dirX + nz * dirZ;
          const dampedNx = backDot < -0.5 ? nx - dirX * backDot * 0.65 : nx;
          const dampedNz = backDot < -0.5 ? nz - dirZ * backDot * 0.65 : nz;
          avoidX += dampedNx * radialWeight;
          avoidZ += dampedNz * radialWeight;
        }

        // Predictive right-hand-rule passing when another bot lies ahead of our heading
        if (aheadDot > 0.15 && d < AVOID_RANGE) {
          const proximity = 1 - d / AVOID_RANGE;
          // Right-hand perpendicular to walking heading: (-dirZ, dirX)
          const sideX = -dirZ;
          const sideZ = dirX;
          // Keep consistent right-hand passing bias for oncoming walkers; steer around wider side for stationary bots
          const lateralDot = sideX * toOtherX + sideZ * toOtherZ;
          const sideSign = other.mode === "walking" ? 1 : lateralDot > 0.25 ? -1 : 1;
          const sidestep = (0.55 + proximity * 1.65) * aheadDot;
          avoidX += sideX * sideSign * sidestep;
          avoidZ += sideZ * sideSign * sidestep;
          if (d < HARD_BOT_SEPARATION + 0.08 && aheadDot > 0.85 && other.mode !== "walking") {
            blockedAhead = true;
          }
        }
      }

      let velX = dirX * state.walkSpeed + avoidX * state.walkSpeed;
      let velZ = dirZ * state.walkSpeed + avoidZ * state.walkSpeed;
      if (blockedAhead) {
        velX *= 0.65;
        velZ *= 0.65;
      }

      const speed = Math.hypot(velX, velZ);
      const maxSpeed = state.walkSpeed * 1.15;
      if (speed > maxSpeed) {
        velX = (velX / speed) * maxSpeed;
        velZ = (velZ / speed) * maxSpeed;
      }

      const prevX = state.x;
      const prevZ = state.z;
      const candX = state.x + velX * dt;
      const candZ = state.z + velZ * dt;

      if (isPointWalkable(navGrid, candX, candZ)) {
        state.x = candX;
        state.z = candZ;
      } else if (isPointWalkable(navGrid, candX, state.z)) {
        state.x = candX;
      } else if (isPointWalkable(navGrid, state.x, candZ)) {
        state.z = candZ;
      } else {
        // Fallback along clean A* segment so bots near tight doorways still make progress
        const rawX = state.x + dirX * step;
        const rawZ = state.z + dirZ * step;
        if (isPointWalkable(navGrid, rawX, rawZ) || state.waypointIndex >= state.path.length - 1) {
          state.x = rawX;
          state.z = rawZ;
        }
      }

      const moved = Math.hypot(state.x - prevX, state.z - prevZ);
      if (moved > 0.004) {
        state.targetYaw = Math.atan2(state.x - prevX, state.z - prevZ);
        state.yaw = stepAngleToward(state.yaw, state.targetYaw, dt * 7.5);
        state.stuckTimer = 0;
      } else {
        state.stuckTimer = (state.stuckTimer ?? 0) + dt;
        if (state.stuckTimer > 2.4) {
          // Re-path around persistent congestion cleanly toward current goal
          const destPoi = state.targetPoiId ? poiById.get(state.targetPoiId) : undefined;
          const currentGoal = state.path[state.path.length - 1];
          const dest: Vec2 = destPoi
            ? [destPoi.position[0], destPoi.position[2]]
            : currentGoal ?? [station.chair[0], station.chair[2]];
          state.path = findNavPath(navGrid, [state.x, state.z], dest);
          state.waypointIndex = 0;
          state.stuckTimer = 0;
        }
      }

      state.clip = "Walk_Loop";
      continue;
    }

    // Smoothly align facing when stationary/seated/chatting
    state.yaw = stepAngleToward(state.yaw, state.targetYaw, dt * 4.5);

    if (state.behaviorClass !== "roam") {
      // Working, communicating, or paused bots stay seated at their desks
      continue;
    }

    // Roaming bot dwelling at desk or POI
    state.dwellTimer -= dt;
    if (state.dwellTimer <= 0) {
      if (state.targetPoiId) {
        occupiedPoiIds.delete(state.targetPoiId);
        state.targetPoiId = null;
      }

      // 22% chance to go rest at own desk; 78% chance to pick a new POI
      const roll = nextRand(state);
      if (roll < 0.22 && state.mode !== "desk_resting") {
        state.path = findNavPath(
          navGrid,
          [state.x, state.z],
          [station.chair[0], station.chair[2]],
        );
        state.waypointIndex = 0;
        state.mode = "walking";
        state.clip = "Walk_Loop";
      } else {
        const nextPoi = pickAvailablePoi(state, layout.pointsOfInterest, occupiedPoiIds);
        if (nextPoi) {
          occupiedPoiIds.add(nextPoi.id);
          state.targetPoiId = nextPoi.id;
          state.path = findNavPath(
            navGrid,
            [state.x, state.z],
            [nextPoi.position[0], nextPoi.position[2]],
          );
          state.waypointIndex = 0;
          state.mode = "walking";
          state.clip = "Walk_Loop";
        } else {
          state.dwellTimer = 6 + nextRand(state) * 8;
        }
      }
    }
  }

  // Pairwise hard separation pass for walking bots so bodies never interpenetrate
  for (let i = 0; i < allStates.length; i += 1) {
    const a = allStates[i]!;
    if (a.mode !== "walking") continue;
    for (let j = i + 1; j < allStates.length; j += 1) {
      const b = allStates[j]!;
      const rx = a.x - b.x;
      const rz = a.z - b.z;
      const d = Math.hypot(rx, rz);
      if (d >= HARD_BOT_SEPARATION) continue;
      const safeD = Math.max(d, 0.001);
      const nx = d > 0.001 ? rx / safeD : Math.cos(i * 1.7);
      const nz = d > 0.001 ? rz / safeD : Math.sin(i * 1.7);
      const overlap = HARD_BOT_SEPARATION - d;
      if (b.mode === "walking") {
        const half = overlap * 0.52;
        const ax = a.x + nx * half;
        const az = a.z + nz * half;
        const bx = b.x - nx * half;
        const bz = b.z - nz * half;
        if (isPointWalkable(navGrid, ax, az)) {
          a.x = ax;
          a.z = az;
        }
        if (isPointWalkable(navGrid, bx, bz)) {
          b.x = bx;
          b.z = bz;
        }
      } else {
        const ax = a.x + nx * overlap;
        const az = a.z + nz * overlap;
        if (isPointWalkable(navGrid, ax, az)) {
          a.x = ax;
          a.z = az;
        }
      }
    }
  }

  // Pair nearby standing/seated bots into small chatting groups!
  for (let i = 0; i < allStates.length; i += 1) {
    const a = allStates[i]!;
    if (a.mode !== "poi_standing" && a.mode !== "poi_chatting") continue;
    let partner: BotSimState | null = null;
    let bestDist = 2.15;
    for (let j = 0; j < allStates.length; j += 1) {
      if (i === j) continue;
      const b = allStates[j]!;
      if (
        b.mode !== "poi_standing" &&
        b.mode !== "poi_chatting" &&
        b.mode !== "poi_interacting" &&
        b.mode !== "poi_seated"
      ) {
        continue;
      }
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d > 0.35 && d < bestDist) {
        bestDist = d;
        partner = b;
      }
    }
    if (partner) {
      a.mode = "poi_chatting";
      a.clip = "Idle_Talking_Loop";
      a.targetYaw = Math.atan2(partner.x - a.x, partner.z - a.z);
    } else if (a.mode === "poi_chatting") {
      a.mode = "poi_standing";
      a.clip = "Idle_Loop";
    }
  }
}

function arriveAtDestination(
  state: BotSimState,
  station: WorkstationLayout,
  poiById: Map<string, OfficePoi>,
): void {
  state.path = [];
  state.waypointIndex = 0;

  if (state.behaviorClass === "work_desk") {
    state.x = station.chair[0];
    state.z = station.chair[2];
    state.targetYaw = deskSeatedYaw(station);
    state.mode = "desk_working";
    state.clip = "Sitting_Idle_Loop";
    return;
  }
  if (state.behaviorClass === "comm_desk") {
    state.x = station.chair[0];
    state.z = station.chair[2];
    state.targetYaw = deskSeatedYaw(station);
    state.mode = "desk_talking";
    state.clip = "Sitting_Talking_Loop";
    return;
  }
  if (state.behaviorClass === "still") {
    state.x = station.chair[0];
    state.z = station.chair[2];
    state.targetYaw = deskSeatedYaw(station);
    state.mode = "desk_still";
    state.clip = "Sitting_Idle_Loop";
    return;
  }

  const poi = state.targetPoiId ? poiById.get(state.targetPoiId) : undefined;
  if (!poi) {
    // Arrived back at own desk to rest
    state.x = station.chair[0];
    state.z = station.chair[2];
    state.targetYaw = deskSeatedYaw(station);
    state.mode = "desk_resting";
    state.clip = "Sitting_Idle_Loop";
    state.dwellTimer = 12 + nextRand(state) * 16;
    return;
  }

  state.x = poi.position[0];
  state.z = poi.position[2];
  state.targetYaw = poi.facing;

  if (poi.kind === "lounge_seat" || poi.kind === "conference_seat") {
    state.mode = "poi_seated";
    state.clip = nextRand(state) < 0.4 ? "Sitting_Talking_Loop" : "Sitting_Idle_Loop";
    state.dwellTimer = 14 + nextRand(state) * 18;
  } else if (poi.kind === "coffee") {
    state.mode = "poi_interacting";
    state.clip = "Interact";
    state.dwellTimer = 7 + nextRand(state) * 10;
  } else {
    state.mode = "poi_standing";
    state.clip = "Idle_Loop";
    state.dwellTimer = 8 + nextRand(state) * 12;
  }
}
