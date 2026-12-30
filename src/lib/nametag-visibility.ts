// SPDX-License-Identifier: MIT
import * as THREE from "three";
import type { OfficeLayout } from "./office-layout";

export interface OpaqueOccluderBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * Builds the set of opaque architectural walls that block line-of-sight to robots.
 * Deliberately excludes the Conference Room's transparent glass walls and low 1.18m
 * acoustic desk dividers so tags remain visible through glass and over low partitions.
 */
export function buildOpaqueTagOccluders(layout: OfficeLayout): OpaqueOccluderBox[] {
  const occluders: OpaqueOccluderBox[] = [];

  // 1. Coffee Bar architectural walnut backwall & built-in refrigerator millwork surround
  const { coffeeBar } = layout;
  const [cox, , coz] = coffeeBar.origin;
  const backWallW = Math.min(3.92, coffeeBar.width - 0.68);
  const backWallZ = coz - coffeeBar.depth / 2 + 0.56;
  occluders.push({
    id: "coffee-bar-backwall",
    minX: cox - backWallW / 2 - 0.04,
    maxX: cox + backWallW / 2 + 0.04,
    minY: 0,
    maxY: 2.38,
    minZ: backWallZ - 0.44,
    maxZ: backWallZ + 0.36,
  });

  // 2. Conference Room opaque walnut media/TV slat panel on the north wall only
  // (all 4 perimeter walls of the Conference Room are glass, so robots inside stay visible).
  const { conferenceRoom } = layout;
  const [crx, , crz] = conferenceRoom.origin;
  const crMinZ = crz - conferenceRoom.depth / 2;
  occluders.push({
    id: "conference-media-wall",
    minX: crx - 1.12,
    maxX: crx + 1.12,
    minY: 0.15,
    maxY: 2.48,
    minZ: crMinZ + 0.02,
    maxZ: crMinZ + 0.24,
  });

  return occluders;
}

/**
 * Analytic 3D line-segment vs AABB slab intersection test.
 * Returns true if the segment from `origin` to `target` passes through the interior
 * of `box` strictly between the endpoints (`t` in `(0.01, 0.99)`).
 */
export function segmentIntersectsBox(
  origin: readonly [number, number, number],
  target: readonly [number, number, number],
  box: OpaqueOccluderBox,
): boolean {
  const dx = target[0] - origin[0];
  const dy = target[1] - origin[1];
  const dz = target[2] - origin[2];

  let tMin = 0.01;
  let tMax = 0.99;

  // X slab
  if (Math.abs(dx) < 1e-8) {
    if (origin[0] < box.minX || origin[0] > box.maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (box.minX - origin[0]) * inv;
    let t2 = (box.maxX - origin[0]) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  // Y slab
  if (Math.abs(dy) < 1e-8) {
    if (origin[1] < box.minY || origin[1] > box.maxY) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (box.minY - origin[1]) * inv;
    let t2 = (box.maxY - origin[1]) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  // Z slab
  if (Math.abs(dz) < 1e-8) {
    if (origin[2] < box.minZ || origin[2] > box.maxZ) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (box.minZ - origin[2]) * inv;
    let t2 = (box.maxZ - origin[2]) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMax >= tMin;
}

export function isPointOccludedByOpaqueWalls(
  cameraPos: readonly [number, number, number],
  targetPos: readonly [number, number, number],
  occluders: readonly OpaqueOccluderBox[],
): boolean {
  for (const box of occluders) {
    if (segmentIntersectsBox(cameraPos, targetPos, box)) {
      return true;
    }
  }
  return false;
}

export interface BotTagVisibilityInput {
  worldX: number;
  worldZ: number;
  seated: boolean;
  robotScale: number;
  camera: THREE.Camera;
  viewportWidth: number;
  viewportHeight: number;
  occluders: readonly OpaqueOccluderBox[];
  cameraPreset: string;
  presetTarget: readonly [number, number, number] | null;
  botDivision: string;
}

export interface BotTagVisibilityResult {
  visible: boolean;
  sx: number;
  sy: number;
  distToCamera: number;
  inFocusedArea: boolean;
}

const _headWorld = new THREE.Vector3();
const _headCam = new THREE.Vector3();
const _headNdc = new THREE.Vector3();
const _tagWorld = new THREE.Vector3();
const _tagCam = new THREE.Vector3();
const _tagNdc = new THREE.Vector3();

/**
 * Evaluates whether a robot is genuinely visible on screen (in front of the camera,
 * inside the viewport frustum, and not blocked by an opaque wall) and returns the
 * exact screen coordinates of its nametag anchor.
 */
export function evaluateBotTagVisibility(
  input: BotTagVisibilityInput,
): BotTagVisibilityResult {
  const {
    worldX,
    worldZ,
    seated,
    robotScale,
    camera,
    viewportWidth,
    viewportHeight,
    occluders,
    cameraPreset,
    presetTarget,
    botDivision,
  } = input;

  // Head center & tag anchor match OptimusBotInstance's exact scaled local Y coordinates
  const headY = (seated ? 1.34 : 1.66) * robotScale;
  const tagY = (seated ? 1.56 : 1.94) * robotScale;

  _headWorld.set(worldX, headY, worldZ);
  _tagWorld.set(worldX, tagY, worldZ);

  const distToCamera = camera.position.distanceTo(_headWorld);

  // 1. Strict front-of-camera check in camera space (-Z is forward in Three.js)
  _headCam.copy(_headWorld).applyMatrix4(camera.matrixWorldInverse);
  _tagCam.copy(_tagWorld).applyMatrix4(camera.matrixWorldInverse);
  const minDepth = camera instanceof THREE.PerspectiveCamera ? Math.max(camera.near, 0.35) : 0.35;
  if (_headCam.z >= -minDepth || _tagCam.z >= -minDepth) {
    return { visible: false, sx: -9999, sy: -9999, distToCamera, inFocusedArea: false };
  }

  // 2. Project both the robot's head and tag anchor into NDC
  _headNdc.copy(_headWorld).project(camera);
  _tagNdc.copy(_tagWorld).project(camera);

  const sx = (_tagNdc.x * 0.5 + 0.5) * viewportWidth;
  const sy = (-_tagNdc.y * 0.5 + 0.5) * viewportHeight;

  const headOnScreen =
    _headNdc.z >= -1 &&
    _headNdc.z <= 1 &&
    _headNdc.x >= -0.98 &&
    _headNdc.x <= 0.98 &&
    _headNdc.y >= -0.98 &&
    _headNdc.y <= 0.98;

  const tagOnScreen =
    _tagNdc.z >= -1 &&
    _tagNdc.z <= 1 &&
    _tagNdc.x >= -0.99 &&
    _tagNdc.x <= 0.99 &&
    _tagNdc.y >= -0.99 &&
    _tagNdc.y <= 0.99;

  if (!headOnScreen || !tagOnScreen) {
    return { visible: false, sx, sy, distToCamera, inFocusedArea: false };
  }

  // 3. Opaque wall occlusion check (blocks tags behind solid walls like the Coffee Bar
  // backwall while keeping tags visible through the transparent glass Conference Room)
  const camPos: [number, number, number] = [
    camera.position.x,
    camera.position.y,
    camera.position.z,
  ];
  if (isPointOccludedByOpaqueWalls(camPos, [worldX, headY, worldZ], occluders)) {
    return { visible: false, sx, sy, distToCamera, inFocusedArea: false };
  }

  // 4. Determine whether the robot belongs to the currently focused room/wing
  let inFocusedArea = false;
  if (cameraPreset !== "overview") {
    if (botDivision === cameraPreset) {
      inFocusedArea = true;
    } else if (presetTarget) {
      const distToTarget = Math.hypot(worldX - presetTarget[0], worldZ - presetTarget[2]);
      if (distToTarget <= 5.2) {
        inFocusedArea = true;
      }
    }
    // In zoomed room presets, drop far-away background bots across the penthouse
    // while keeping overview completely uncapped.
    if (!inFocusedArea && distToCamera > 15.5) {
      return { visible: false, sx, sy, distToCamera, inFocusedArea: false };
    }
  }

  return { visible: true, sx, sy, distToCamera, inFocusedArea };
}
