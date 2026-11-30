// Headless checks for the POI index and obstacle-aware navigation.
import * as THREE from 'three';
import { buildCollider } from '../src/game/collision.js';
import { buildNavGrid, nearestWalkableNode, findRoute } from '../src/game/navigation.js';
import { POI_DEFINITIONS, resolvePOIs } from '../src/data/pois.js';
import { buildSearchIndex, searchPOIs } from '../src/game/search.js';

const cfg = { height: 1.7, radius: 0.28, accel: 12, gravity: 22, maxRise: 0.35, walkable: 0.6 };
const navCfg = { cellSize: 0.32, maxCells: 120, clearance: 0.04, headroom: 0.15, step: 0.22, speed: 1.7 };
const room = new THREE.Group();
const shell = new THREE.Mesh(new THREE.BoxGeometry(4, 2.6, 5));
shell.position.set(0, 1.3, 0);
const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.6, 0.6));
pillar.position.set(0.8, 1.3, 0.5);
room.add(shell, pillar);
const world = buildCollider(room);

let failures = 0;
const fail = (m) => { failures++; console.error('FAIL', m); };
const ok = (cond, m) => { if (!cond) fail(m); };

const grid = buildNavGrid(world, cfg, navCfg);
ok(grid.count > 20, `too few walkable cells: ${grid.count}`);
ok(grid.count < grid.cols * grid.rows, 'pillar/walls marked walkable');

const start = nearestWalkableNode(grid, -1.5, -1.8);
const goal = nearestWalkableNode(grid, 1.5, 1.8);
ok(!!start && !!goal, 'could not snap route endpoints to the floor');
const route = start && goal ? findRoute(grid, new THREE.Vector3(start.x, start.y, start.z), new THREE.Vector3(goal.x, goal.y, goal.z)) : null;
ok(!!route && route.points.length >= 2, 'no route across the room');
if (route) {
  // Every straightened segment must still stay on walkable cells.
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1];
    const b = route.points[i];
    const steps = Math.ceil(a.distanceTo(b) / (grid.cell * 0.3));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const ix = Math.floor((x - grid.minX) / grid.cell);
      const iz = Math.floor((z - grid.minZ) / grid.cell);
      ok(ix >= 0 && iz >= 0 && ix < grid.cols && iz < grid.rows && grid.walkable[iz * grid.cols + ix],
        `route segment ${i} cuts through an obstacle at ${x.toFixed(2)},${z.toFixed(2)}`);
    }
  }
  for (const p of route.points) {
    const insidePillar = p.x > 0.5 && p.x < 1.1 && p.z > 0.2 && p.z < 0.8;
    ok(!insidePillar, `route crosses pillar at ${p.x.toFixed(2)},${p.z.toFixed(2)}`);
  }
  ok(route.points.every((q) => Math.abs(q.x) < 2.2 && Math.abs(q.z) < 2.7), 'route left the room');
}

const pois = resolvePOIs(grid, POI_DEFINITIONS);
ok(pois.length === POI_DEFINITIONS.length, `only ${pois.length}/${POI_DEFINITIONS.length} POIs resolved`);
ok(pois.every((p) => p.position.y > -0.1 && grid.walkable[p.nodeIndex]), 'POI not on a walkable floor');
for (const poi of pois) {
  const path = findRoute(grid, new THREE.Vector3(start.x, start.y, start.z), poi.position);
  ok(!!path && path.length > 0, `no path to ${poi.id}`);
}

const index = buildSearchIndex(pois);
const hits = (query) => searchPOIs(index, query, { pois, origin: new THREE.Vector3(start.x, 0, start.z) });
ok(hits('kitchen')[0]?.poi.id === 'kitchen', 'label match should outrank a description mention');
ok(hits('cook')[0]?.poi.id === 'kitchen', 'cooking alias not indexed');
ok(hits('living sofa')[0]?.poi.id === 'living', 'multi-word search failed');
ok(hits('kitchen sink').length === 1, 'term intersection failed');
ok(hits('daylight')[0]?.poi.id === 'window-balcony', 'description tokens not indexed');
ok(hits('zzzznotathing').length === 0, 'nonsense query returned results');
ok(hits('').length === pois.length, 'empty query should list every POI');
ok(searchPOIs(index, '', { pois, category: 'quiet' }).every((p) => p.poi.category === 'quiet'), 'category filter failed');

console.log(failures ? `${failures} failure(s)` : 'POI + navigation tests passed');
process.exit(failures ? 1 : 0);
