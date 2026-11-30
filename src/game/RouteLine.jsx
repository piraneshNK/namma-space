import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import { POI_CATEGORIES } from '../data/pois.js';

/** Visible floor-hugging guide for the active A* route. */
export default function RouteLine({ route }) {
  const points = useMemo(
    () => (route?.points?.length > 1 ? route.points.map((p) => [p.x, p.y + 0.07, p.z]) : null),
    [route],
  );
  if (!points) return null;
  const color = POI_CATEGORIES[route.poi.category]?.color ?? '#22d3ee';
  const end = route.points[route.points.length - 1];

  return (
    <>
      <Line points={points} color={color} lineWidth={3} transparent opacity={0.95} depthWrite={false} />
      <mesh position={[end.x, end.y + 0.04, end.z]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.32, 0.42, 40]} />
        <meshBasicMaterial color={color} transparent opacity={0.9} side={2} depthWrite={false} />
      </mesh>
    </>
  );
}
