import * as THREE from 'three';
import { resolveCapsule } from './collision.js';

// Walkability grid derived from the same BVH used for capsule collision.
// A cell is only walkable when a floor can be probed below it, the floor is
// flat enough, the capsule fits and there is headroom for the whole body.

const _ray = new THREE.Ray();
const _up = new THREE.Vector3(0, 1, 0);
const _down = new THREE.Vector3(0, -1, 0);
const _capPos = new THREE.Vector3();
const _capVel = new THREE.Vector3();
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function sampleFloor(world, x, z, probeY, headroom) {
  _ray.origin.set(x, probeY, z);
  _ray.direction.copy(_down);
  const hit = world.bvh.raycastFirst(_ray, THREE.DoubleSide);
  if (!hit?.face || Math.abs(hit.face.normal.y) < 0.6) return null;
  const y = hit.point.y;
  // A hit at/above the probe is the top of an obstacle (or the ceiling), not a floor.
  if (y >= probeY - 0.05) return null;
  _ray.origin.set(x, y + 0.05, z);
  _ray.direction.copy(_up);
  const above = world.bvh.raycastFirst(_ray, THREE.DoubleSide);
  if (above && above.distance < headroom) return null;
  return y;
}

/** Probe the room mesh on a regular XZ lattice and mark cells a person can stand in. */
export function buildNavGrid(world, playerCfg, navCfg) {
  const bounds = world.bounds;
  const size = bounds.getSize(new THREE.Vector3());
  const cell = Math.max(navCfg.cellSize, Math.max(size.x, size.z) / navCfg.maxCells);
  const cols = Math.max(1, Math.ceil(size.x / cell));
  const rows = Math.max(1, Math.ceil(size.z / cell));
  const radius = playerCfg.radius + (navCfg.clearance ?? 0.04);
  const headroom = playerCfg.height + (navCfg.headroom ?? 0.15);
  const step = navCfg.step ?? 0.22;
  // Stay below the ceiling so a closed room can be probed from the inside.
  const probeY = bounds.min.y + Math.min(headroom + 0.6, Math.max(0.5, size.y - 0.2));

  const walkable = new Uint8Array(cols * rows);
  const floorY = new Float32Array(cols * rows);
  let count = 0;

  for (let iz = 0; iz < rows; iz++) {
    const z = bounds.min.z + (iz + 0.5) * cell;
    for (let ix = 0; ix < cols; ix++) {
      const x = bounds.min.x + (ix + 0.5) * cell;
      const y = sampleFloor(world, x, z, probeY, headroom);
      if (y === null) continue;
      let flat = true;
      for (const [ox, oz] of [[radius, 0], [-radius, 0], [0, radius], [0, -radius]]) {
        const side = sampleFloor(world, x + ox, z + oz, probeY, headroom);
        if (side === null || Math.abs(side - y) > step) { flat = false; break; }
      }
      if (!flat) continue;
      // Vertical probes alone can't tell an open floor from a floor inside a
      // tall solid. Re-run the real capsule resolver at this spot: if the body
      // has to be pushed sideways, the cell is blocked.
      _capPos.set(x, y + 0.02, z);
      _capVel.set(0, 0, 0);
      resolveCapsule(world.bvh, _capPos, _capVel, 1 / 60, radius, playerCfg.height, playerCfg.walkable ?? 0.6);
      if (Math.hypot(_capPos.x - x, _capPos.z - z) > 0.03 || _capPos.y > y + 0.08) continue;
      const i = iz * cols + ix;
      walkable[i] = 1;
      floorY[i] = y;
      count++;
    }
  }

  return {
    bounds: bounds.clone(), cols, rows, cell, step,
    minX: bounds.min.x, minZ: bounds.min.z,
    maxX: bounds.min.x + cols * cell, maxZ: bounds.min.z + rows * cell,
    walkable, floorY, count,
  };
}

function nodeAt(grid, ix, iz) {
  if (ix < 0 || iz < 0 || ix >= grid.cols || iz >= grid.rows) return null;
  const index = iz * grid.cols + ix;
  if (!grid.walkable[index]) return null;
  return {
    index, ix, iz,
    x: grid.minX + (ix + 0.5) * grid.cell,
    z: grid.minZ + (iz + 0.5) * grid.cell,
    y: grid.floorY[index],
  };
}

/** Cell containing a point (no snapping) — used for honest line-of-sight checks. */
function exactNode(grid, x, z) {
  return nodeAt(grid, Math.floor((x - grid.minX) / grid.cell), Math.floor((z - grid.minZ) / grid.cell));
}

/** Closest standable cell to a world point, searched outward in square rings. */
export function nearestWalkableNode(grid, x, z, maxRings = 24) {
  const ix = clamp(Math.floor((x - grid.minX) / grid.cell), 0, grid.cols - 1);
  const iz = clamp(Math.floor((z - grid.minZ) / grid.cell), 0, grid.rows - 1);
  for (let ring = 0; ring <= maxRings; ring++) {
    let best = null;
    let bestD = Infinity;
    for (let dz = -ring; dz <= ring; dz++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        const node = nodeAt(grid, ix + dx, iz + dz);
        if (!node) continue;
        const d = (node.x - x) ** 2 + (node.z - z) ** 2;
        if (d < bestD) { bestD = d; best = node; }
      }
    }
    if (best) return best;
  }
  return null;
}

class MinHeap {
  constructor() { this.items = []; }
  get size() { return this.items.length; }
  push(node) {
    const a = this.items;
    a.push(node);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

const NEIGHBOURS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

function heuristic(a, b, cell) {
  const dx = Math.abs(a.ix - b.ix);
  const dz = Math.abs(a.iz - b.iz);
  return cell * (Math.SQRT2 * Math.min(dx, dz) + Math.abs(dx - dz));
}

/** Can a straight walk from a to b stay on the walkable lattice? */
function hasLineOfSight(grid, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  // Sample finely: a coarse walk can jump diagonally across the corner of a blocked cell.
  const steps = Math.ceil(Math.hypot(dx, dz) / (grid.cell * 0.2));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const node = exactNode(grid, a.x + dx * t, a.z + dz * t);
    if (!node) return false;
    const expected = a.y + (b.y - a.y) * t;
    if (Math.abs(node.y - expected) > grid.step * 1.6) return false;
  }
  return true;
}

/**
 * Obstacle-aware A* route between two world points.
 * Returns world-space floor points, already string-pulled to remove grid zig-zags.
 */
export function findRoute(grid, from, to) {
  const start = nearestWalkableNode(grid, from.x, from.z);
  const goal = nearestWalkableNode(grid, to.x, to.z);
  if (!start || !goal) return null;

  const total = grid.cols * grid.rows;
  const g = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const open = new MinHeap();
  g[start.index] = 0;
  open.push({ index: start.index, f: heuristic(start, goal, grid.cell) });

  while (open.size) {
    const current = open.pop();
    if (closed[current.index]) continue;
    if (current.index === goal.index) break;
    closed[current.index] = 1;
    const ix = current.index % grid.cols;
    const iz = Math.floor(current.index / grid.cols);
    const cy = grid.floorY[current.index];

    for (const [dx, dz, weight] of NEIGHBOURS) {
      const nix = ix + dx;
      const niz = iz + dz;
      const ni = niz * grid.cols + nix;
      if (nix < 0 || niz < 0 || nix >= grid.cols || niz >= grid.rows) continue;
      if (!grid.walkable[ni] || closed[ni]) continue;
      const y = grid.floorY[ni];
      if (Math.abs(y - cy) > grid.step) continue;
      // Disallow cutting the corner of an obstacle on diagonals.
      if (dx && dz) {
        if (!grid.walkable[iz * grid.cols + nix] || !grid.walkable[niz * grid.cols + ix]) continue;
      }
      const cost = grid.cell * weight + Math.abs(y - cy) * 0.5;
      const tentative = g[current.index] + cost;
      if (tentative >= g[ni]) continue;
      g[ni] = tentative;
      cameFrom[ni] = current.index;
      const node = { index: ni, ix: nix, iz: niz };
      open.push({ index: ni, f: tentative + heuristic(node, goal, grid.cell) });
    }
  }

  if (cameFrom[goal.index] === -1 && goal.index !== start.index) return null;
  const indices = [];
  for (let i = goal.index; i !== -1; i = cameFrom[i]) {
    indices.push(i);
    if (i === start.index) break;
  }
  indices.reverse();

  const nodes = indices.map((i) => ({
    index: i,
    ix: i % grid.cols,
    iz: Math.floor(i / grid.cols),
    x: grid.minX + ((i % grid.cols) + 0.5) * grid.cell,
    z: grid.minZ + (Math.floor(i / grid.cols) + 0.5) * grid.cell,
    y: grid.floorY[i],
  }));

  const points = nodes.map((n) => new THREE.Vector3(n.x, n.y, n.z));
  const simple = [];
  for (let i = 0; i < points.length;) {
    simple.push(points[i]);
    if (i === points.length - 1) break;
    let next = i + 1;
    for (let j = points.length - 1; j > i + 1; j--) {
      if (hasLineOfSight(grid, points[i], points[j])) { next = j; break; }
    }
    i = next;
  }

  const route = [new THREE.Vector3(from.x, start.y, from.z), ...simple.slice(1)];
  route[route.length - 1] = new THREE.Vector3(to.x, goal.y, to.z);
  let length = 0;
  for (let i = 1; i < route.length; i++) length += route[i].distanceTo(route[i - 1]);
  return { points: route, nodes: nodes.length, length };
}
