// SPDX-License-Identifier: MIT
import type { LayoutBounds, ObstacleBox, OfficeLayout } from "./office-layout";

export type Vec2 = [number, number];

export interface NavGrid {
  cellSize: number;
  cols: number;
  rows: number;
  originX: number;
  originZ: number;
  blocked: Uint8Array;
}

const DEFAULT_CELL_SIZE = 0.4;
const WALL_PADDING = 0.22;
const FURNITURE_PADDING = 0.24;
const PERIMETER_MARGIN = 0.95;

export function buildNavGrid(
  layout: OfficeLayout,
  cellSize: number = DEFAULT_CELL_SIZE,
): NavGrid {
  const { minX, maxX, minZ, maxZ } = layout.bounds;
  const cols = Math.max(4, Math.ceil((maxX - minX) / cellSize));
  const rows = Math.max(4, Math.ceil((maxZ - minZ) / cellSize));
  const blocked = new Uint8Array(cols * rows);

  // Mark perimeter margin around exterior glass walls & corner planters
  for (let r = 0; r < rows; r += 1) {
    const wz = minZ + (r + 0.5) * cellSize;
    for (let c = 0; c < cols; c += 1) {
      const wx = minX + (c + 0.5) * cellSize;
      if (
        wx < minX + PERIMETER_MARGIN ||
        wx > maxX - PERIMETER_MARGIN ||
        wz < minZ + PERIMETER_MARGIN ||
        wz > maxZ - PERIMETER_MARGIN
      ) {
        blocked[r * cols + c] = 1;
      }
    }
  }

  for (const obs of layout.obstacles) {
    const pad = obs.kind === "wall" ? WALL_PADDING : FURNITURE_PADDING;
    const c0 = Math.max(0, Math.floor((obs.minX - pad - minX) / cellSize));
    const c1 = Math.min(cols - 1, Math.floor((obs.maxX + pad - minX) / cellSize));
    const r0 = Math.max(0, Math.floor((obs.minZ - pad - minZ) / cellSize));
    const r1 = Math.min(rows - 1, Math.floor((obs.maxZ + pad - minZ) / cellSize));
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        blocked[r * cols + c] = 1;
      }
    }
  }

  // Explicitly carve the conference room doorway open so bots can always enter/exit cleanly
  const door = layout.conferenceRoom.door;
  const doorHalf = Math.max(0.45, door.width / 2 - 0.2);
  const dc0 = Math.max(0, Math.floor((door.x - doorHalf - minX) / cellSize));
  const dc1 = Math.min(cols - 1, Math.floor((door.x + doorHalf - minX) / cellSize));
  const dr0 = Math.max(0, Math.floor((door.z - 0.48 - minZ) / cellSize));
  const dr1 = Math.min(rows - 1, Math.floor((door.z + 0.48 - minZ) / cellSize));
  for (let r = dr0; r <= dr1; r += 1) {
    for (let c = dc0; c <= dc1; c += 1) {
      blocked[r * cols + c] = 0;
    }
  }

  return {
    cellSize,
    cols,
    rows,
    originX: minX,
    originZ: minZ,
    blocked,
  };
}

function worldToCell(grid: NavGrid, x: number, z: number): [number, number] {
  const c = Math.max(0, Math.min(grid.cols - 1, Math.floor((x - grid.originX) / grid.cellSize)));
  const r = Math.max(0, Math.min(grid.rows - 1, Math.floor((z - grid.originZ) / grid.cellSize)));
  return [c, r];
}

function cellToWorld(grid: NavGrid, c: number, r: number): Vec2 {
  return [
    grid.originX + (c + 0.5) * grid.cellSize,
    grid.originZ + (r + 0.5) * grid.cellSize,
  ];
}

function isWalkable(grid: NavGrid, c: number, r: number): boolean {
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return false;
  return grid.blocked[r * grid.cols + c] === 0;
}

export function isPointWalkable(grid: NavGrid, x: number, z: number): boolean {
  const c = Math.floor((x - grid.originX) / grid.cellSize);
  const r = Math.floor((z - grid.originZ) / grid.cellSize);
  return isWalkable(grid, c, r);
}

function nearestWalkableCell(grid: NavGrid, startC: number, startR: number): [number, number] | null {
  if (isWalkable(grid, startC, startR)) return [startC, startR];
  const maxRadius = 10;
  for (let rad = 1; rad <= maxRadius; rad += 1) {
    let best: [number, number] | null = null;
    let bestDist = Infinity;
    for (let dr = -rad; dr <= rad; dr += 1) {
      for (let dc = -rad; dc <= rad; dc += 1) {
        if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
        const nc = startC + dc;
        const nr = startR + dr;
        if (!isWalkable(grid, nc, nr)) continue;
        const d = dc * dc + dr * dr;
        if (d < bestDist) {
          bestDist = d;
          best = [nc, nr];
        }
      }
    }
    if (best) return best;
  }
  return null;
}

function hasLineOfSight(grid: NavGrid, c0: number, r0: number, c1: number, r1: number): boolean {
  const steps = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0)) * 2;
  if (steps === 0) return isWalkable(grid, c0, r0);
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const c = Math.round(c0 + (c1 - c0) * t);
    const r = Math.round(r0 + (r1 - r0) * t);
    if (!isWalkable(grid, c, r)) return false;
  }
  return true;
}

const NEIGHBORS: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

export function findNavPath(grid: NavGrid, from: Vec2, to: Vec2): Vec2[] {
  const [rawSC, rawSR] = worldToCell(grid, from[0], from[1]);
  const [rawGC, rawGR] = worldToCell(grid, to[0], to[1]);
  const start = nearestWalkableCell(grid, rawSC, rawSR);
  const goal = nearestWalkableCell(grid, rawGC, rawGR);
  if (!start || !goal) return [to];

  const [sc, sr] = start;
  const [gc, gr] = goal;
  if (sc === gc && sr === gr) return [to];

  const total = grid.cols * grid.rows;
  const gScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);

  const startIdx = sr * grid.cols + sc;
  const goalIdx = gr * grid.cols + gc;
  gScore[startIdx] = 0;

  // Lightweight binary min-heap for A* open set
  const heapIdx: number[] = [startIdx];
  const heapF: number[] = [Math.hypot(gc - sc, gr - sr)];

  const heapPush = (idx: number, f: number) => {
    heapIdx.push(idx);
    heapF.push(f);
    let i = heapIdx.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heapF[parent]! <= heapF[i]!) break;
      const ti = heapIdx[parent]!;
      const tf = heapF[parent]!;
      heapIdx[parent] = heapIdx[i]!;
      heapF[parent] = heapF[i]!;
      heapIdx[i] = ti;
      heapF[i] = tf;
      i = parent;
    }
  };

  const heapPop = (): number => {
    const top = heapIdx[0]!;
    const lastI = heapIdx.pop()!;
    const lastF = heapF.pop()!;
    if (heapIdx.length > 0) {
      heapIdx[0] = lastI;
      heapF[0] = lastF;
      let i = 0;
      const len = heapIdx.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < len && heapF[l]! < heapF[smallest]!) smallest = l;
        if (r < len && heapF[r]! < heapF[smallest]!) smallest = r;
        if (smallest === i) break;
        const ti = heapIdx[smallest]!;
        const tf = heapF[smallest]!;
        heapIdx[smallest] = heapIdx[i]!;
        heapF[smallest] = heapF[i]!;
        heapIdx[i] = ti;
        heapF[i] = tf;
        i = smallest;
      }
    }
    return top;
  };

  let found = false;
  while (heapIdx.length > 0) {
    const current = heapPop();
    if (current === goalIdx) {
      found = true;
      break;
    }
    if (closed[current]) continue;
    closed[current] = 1;

    const cc = current % grid.cols;
    const cr = Math.floor(current / grid.cols);
    const curG = gScore[current]!;

    for (const [dc, dr, cost] of NEIGHBORS) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (!isWalkable(grid, nc, nr)) continue;
      // Prevent diagonal corner cutting across wall/furniture corners
      if (dc !== 0 && dr !== 0) {
        if (!isWalkable(grid, cc + dc, cr) || !isWalkable(grid, cc, cr + dr)) continue;
      }
      const nIdx = nr * grid.cols + nc;
      if (closed[nIdx]) continue;
      const tentativeG = curG + cost;
      if (tentativeG < gScore[nIdx]!) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        const h = Math.hypot(gc - nc, gr - nr);
        heapPush(nIdx, tentativeG + h);
      }
    }
  }

  if (!found) {
    return [cellToWorld(grid, gc, gr), to];
  }

  // Reconstruct cell path
  const cells: [number, number][] = [];
  let cursor = goalIdx;
  while (cursor !== -1) {
    cells.push([cursor % grid.cols, Math.floor(cursor / grid.cols)]);
    if (cursor === startIdx) break;
    cursor = cameFrom[cursor]!;
  }
  cells.reverse();

  // Line-of-sight string-pulling to smooth zigzag A* steps into natural walking paths
  const smoothed: [number, number][] = [cells[0]!];
  let anchor = 0;
  while (anchor < cells.length - 1) {
    let farthest = anchor + 1;
    for (let test = cells.length - 1; test > anchor + 1; test -= 1) {
      if (hasLineOfSight(grid, cells[anchor]![0], cells[anchor]![1], cells[test]![0], cells[test]![1])) {
        farthest = test;
        break;
      }
    }
    smoothed.push(cells[farthest]!);
    anchor = farthest;
  }

  const waypoints: Vec2[] = smoothed.slice(1).map(([c, r]) => cellToWorld(grid, c, r));
  // Append exact final destination so seated/standing alignment is crisp
  const last = waypoints[waypoints.length - 1];
  if (!last || Math.hypot(last[0] - to[0], last[1] - to[1]) > 0.08) {
    waypoints.push(to);
  }
  return waypoints;
}

export function segmentIntersectsBox(a: Vec2, b: Vec2, box: ObstacleBox): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const checks: [number, number][] = [
    [-dx, a[0] - box.minX],
    [dx, box.maxX - a[0]],
    [-dz, a[1] - box.minZ],
    [dz, box.maxZ - a[1]],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-8) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

export function pathAvoidsWalls(path: Vec2[], obstacles: ObstacleBox[]): boolean {
  const walls = obstacles.filter((o) => o.kind === "wall");
  for (let i = 0; i < path.length - 1; i += 1) {
    for (const wall of walls) {
      if (segmentIntersectsBox(path[i]!, path[i + 1]!, wall)) {
        return false;
      }
    }
  }
  return true;
}

export function clampToBounds(pos: Vec2, bounds: LayoutBounds, margin = 0.85): Vec2 {
  return [
    Math.max(bounds.minX + margin, Math.min(bounds.maxX - margin, pos[0])),
    Math.max(bounds.minZ + margin, Math.min(bounds.maxZ - margin, pos[1])),
  ];
}
