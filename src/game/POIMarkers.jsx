import { Html } from '@react-three/drei';
import { POI_CATEGORIES } from '../data/pois.js';

/** Fixed spatial tags: whole tag (ring, stem, pin, label) is hoverable/clickable. */
export default function POIMarkers({ pois, activeId, hoveredId, onSelect, onHover, onMoveTo }) {
  const bind = (poi) => ({
    onClick: (e) => { e.stopPropagation(); onMoveTo?.(poi); },
    onPointerOver: (e) => { e.stopPropagation(); document.body.style.cursor = 'pointer'; onHover?.(poi.id); },
    onPointerOut: () => { document.body.style.cursor = ''; onHover?.(null); },
  });

  return (
    <>
      {pois.map((poi) => {
        const color = POI_CATEGORIES[poi.category]?.color ?? '#22d3ee';
        const active = activeId === poi.id;
        const hovered = hoveredId === poi.id;
        const hot = active || hovered;
        const handlers = bind(poi);
        return (
          <group key={poi.id} position={[poi.position.x, poi.position.y, poi.position.z]}>
            {/* Invisible hit area covering full tag for easy pointer selection */}
            <mesh position={[0, 0.6, 0]} {...handlers}>
              <cylinderGeometry args={[0.28, 0.28, 1.3, 8]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>

            <mesh rotation-x={-Math.PI / 2} position={[0, 0.015, 0]} {...handlers}>
              <ringGeometry args={[hot ? 0.22 : 0.14, hot ? 0.34 : 0.22, 40]} />
              <meshBasicMaterial color={color} transparent opacity={hot ? 1 : 0.75} side={2} depthWrite={false} />
            </mesh>
            <mesh position={[0, 0.42, 0]} {...handlers}>
              <cylinderGeometry args={[hot ? 0.012 : 0.008, hot ? 0.012 : 0.008, 0.8, 8]} />
              <meshBasicMaterial color={color} transparent opacity={hot ? 0.95 : 0.7} depthWrite={false} />
            </mesh>
            <mesh position={[0, 0.86, 0]} {...handlers}>
              <sphereGeometry args={[hot ? 0.085 : 0.055, 14, 14]} />
              <meshBasicMaterial color={hot ? '#ffffff' : color} toneMapped={false} />
            </mesh>

            <Html
              position={[0, 1.08, 0]}
              center
              distanceFactor={9}
              zIndexRange={[4, 0]}
              style={{ pointerEvents: 'auto' }}
            >
              <div
                className={`poi-tag${hot ? ' active' : ''}`}
                style={{ '--tag': color, pointerEvents: 'auto', cursor: 'pointer' }}
                onClick={(e) => { e.stopPropagation(); onMoveTo?.(poi); }}
                onPointerEnter={() => { document.body.style.cursor = 'pointer'; onHover?.(poi.id); }}
                onPointerLeave={() => { document.body.style.cursor = ''; onHover?.(null); }}
              >
                <span className="poi-tag-dot" />
                {poi.label}
              </div>
            </Html>
          </group>
        );
      })}
    </>
  );
}
