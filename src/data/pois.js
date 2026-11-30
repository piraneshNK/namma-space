import * as THREE from 'three';
import { nearestWalkableNode } from '../game/navigation.js';

/** Fixed, curated tags. nx/nz are relative positions inside the room bounds;
 *  at load time each tag is snapped to the nearest walkable floor cell. */
export const POI_CATEGORIES = {
  access: { label: 'Access', color: '#fbbf24' },
  living: { label: 'Living', color: '#22d3ee' },
  kitchen: { label: 'Kitchen', color: '#a3e635' },
  quiet: { label: 'Quiet', color: '#c084fc' },
  detail: { label: 'Detail', color: '#f472b6' },
};

export const POI_DEFINITIONS = [
  {
    id: 'entrance', label: 'Entrance', category: 'access', nx: 0.15, nz: 0.08,
    description: 'Main entrance at the far corner of the apartment — start or end your walkthrough here.',
    keywords: ['entrance', 'entry', 'door', 'exit', 'front', 'welcome'],
  },
  {
    id: 'living', label: 'Living area', category: 'living', nx: 0.45, nz: 0.52,
    description: 'Open living space with seating, set up for relaxing and spending time.',
    keywords: ['living', 'sofa', 'couch', 'seating', 'lounge', 'sit', 'relax'],
  },
  {
    id: 'pc-area', label: 'PC area', category: 'detail', nx: 0.55, nz: 0.44,
    description: 'Dedicated desk and PC setup area for work, study, or gaming.',
    keywords: ['pc', 'computer', 'desk', 'workstation', 'gaming', 'study', 'work', 'monitor'],
  },
  {
    id: 'kitchen', label: 'Kitchen', category: 'kitchen', nx: 0.65, nz: 0.22,
    description: 'Kitchen counter and storage area for cooking and daily use.',
    keywords: ['kitchen', 'cooking', 'sink', 'counter', 'cabinet', 'food', 'cook'],
  },
  {
    id: 'window-balcony', label: 'Window / balcony', category: 'quiet', nx: 0.82, nz: 0.9,
    description: 'Bright window and balcony side with natural light and an outside-facing view.',
    keywords: ['window', 'balcony', 'light', 'daylight', 'outside', 'view', 'sun'],
  },
];

export function resolvePOIs(grid, definitions = POI_DEFINITIONS) {
  const width = grid.maxX - grid.minX;
  const depth = grid.maxZ - grid.minZ;
  const resolved = [];
  for (const def of definitions) {
    const x = grid.minX + def.nx * width;
    const z = grid.minZ + def.nz * depth;
    const node = nearestWalkableNode(grid, x, z);
    if (!node) continue;
    resolved.push({
      ...def,
      nodeIndex: node.index,
      position: new THREE.Vector3(node.x, node.y + 0.02, node.z),
    });
  }
  return resolved;
}
