import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import config from './config';
import Room from './game/Room';
import Player from './game/Player';
import { buildNavGrid } from './game/navigation';
import { resolvePOIs } from './data/pois.js';
import { buildSearchIndex } from './game/search.js';
import POIMarkers from './game/POIMarkers.jsx';
import RouteLine from './game/RouteLine.jsx';
import Overlay from './ui/Overlay';
import SearchPanel from './ui/SearchPanel.jsx';
import TouchControls from './ui/TouchControls';
import { input, installInput, isTouch } from './game/input';

class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="panel center">
        <h1>Couldn’t load the room</h1>
        <p className="dim">Make sure the file exists at <code>{config.modelUrl}</code> (put it in <code>public/room.glb</code>).</p>
        <p className="tiny dim">{String(this.state.error?.message || this.state.error)}</p>
      </div>
    );
  }
}

function Lights() {
  // Only matters in PBR mode; baked/unlit scans ignore lights.
  return (
    <>
      <ambientLight intensity={0.5} />
      <hemisphereLight args={['#ffffff', '#6b6358', 0.9]} />
      <Environment resolution={128} background={false}>
        <Lightformer form="rect" intensity={2.2} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[14, 14, 1]} />
        <Lightformer form="rect" intensity={1} position={[6, 2, 0]} rotation-y={-Math.PI / 2} scale={[8, 4, 1]} />
        <Lightformer form="rect" intensity={1} position={[-6, 2, 0]} rotation-y={Math.PI / 2} scale={[8, 4, 1]} />
      </Environment>
    </>
  );
}

const EMPTY_INFO = { index: 0, remaining: 0 };

function lockPointer() {
  if (isTouch || document.pointerLockElement) return;
  try {
    // Pointer lock can be refused by embedded previews; the app still works
    // with drag-to-look and must not abort the state update that follows.
    const result = document.querySelector('canvas')?.requestPointerLock?.();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch { /* pointer lock unavailable */ }
}

export default function App() {
  const [world, setWorld] = useState(null);
  const [navGrid, setNavGrid] = useState(null);
  const [pois, setPois] = useState([]);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [escCount, setEscCount] = useState(0);
  const [selectedPoi, setSelectedPoi] = useState(null);
  const [hoveredPoi, setHoveredPoi] = useState(null);
  const [route, setRoute] = useState(null);
  const [routeStatus, setRouteStatus] = useState('idle');
  const [routeInfo, setRouteInfo] = useState(EMPTY_INFO);
  const [arrived, setArrived] = useState('');
  const playerPos = useRef(new THREE.Vector3());
  const pauseGuard = useRef(false);
  const guardTimer = useRef(null);

  useEffect(() => installInput(), []);
  useEffect(() => () => { document.body.classList.remove('poi-aim'); }, []);
  useEffect(() => {
    input.active = playing && !paused && !menuOpen;
    if (!input.active) { input.moveX = 0; input.moveY = 0; input.sprint = false; }
  }, [playing, paused, menuOpen]);

  // Build the walkability lattice and snap the fixed tags to reachable floors.
  useEffect(() => {
    if (!world) return undefined;
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      if (cancelled) return;
      const grid = buildNavGrid(world, config.player, config.nav);
      setNavGrid(grid);
      setPois(resolvePOIs(grid));
    });
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [world]);

  const searchIndex = useMemo(() => buildSearchIndex(pois), [pois]);

  useEffect(() => {
    if (!isTouch) {
      const onLock = () => {
        if (document.pointerLockElement) { pauseGuard.current = false; return; }
        if (pauseGuard.current) { pauseGuard.current = false; return; }
        // Pointer lock lost via ESC: open menu/freeze (no pause screen).
        setPaused(true);
        setMenuOpen(true);
      };
      document.addEventListener('pointerlockchange', onLock);
      return () => {
        document.removeEventListener('pointerlockchange', onLock);
        clearTimeout(guardTimer.current);
      };
    }
    return undefined;
  }, []);

  useEffect(() => {
    if (routeStatus !== 'arrived') return undefined;
    const timer = setTimeout(() => setRouteStatus('idle'), 5000);
    return () => clearTimeout(timer);
  }, [routeStatus]);

  const start = useCallback(() => {
    lockPointer();
    setPlaying(true);
    setPaused(false);
    setMenuOpen(false);
    setEscCount(0);
  }, []);

  const goHome = useCallback(() => {
    setPlaying(false);
    setPaused(false);
    setMenuOpen(false);
    setEscCount(0);
    setSelectedPoi(null);
    setHoveredPoi(null);
    input.active = false;
    if (document.pointerLockElement) {
      pauseGuard.current = true;
      document.exitPointerLock();
      clearTimeout(guardTimer.current);
      guardTimer.current = setTimeout(() => { pauseGuard.current = false; }, 500);
    }
  }, []);

  const openMenu = useCallback((poi = null) => {
    if (!playing) return;
    setSelectedPoi(poi);
    setMenuOpen(true);
    setPaused(true);
    if (document.pointerLockElement) {
      pauseGuard.current = true;
      document.exitPointerLock();
      clearTimeout(guardTimer.current);
      guardTimer.current = setTimeout(() => { pauseGuard.current = false; }, 500);
    }
  }, [playing]);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    setPaused(false);
    setEscCount(0);
    setSelectedPoi(null);
    if (playing && !document.pointerLockElement) lockPointer();
  }, [playing]);

  const cancelRoute = useCallback(() => {
    setRoute(null);
    setRouteStatus('idle');
    setRouteInfo(EMPTY_INFO);
  }, []);

  const navigateTo = useCallback((poi) => {
    if (!poi) return;
    // Direct pointer jump: place user at the POI location (skip walking route).
    playerPos.current.copy(poi.position);
    setRoute(null);
    setRouteStatus('arrived');
    setArrived(poi.label);
    setRouteInfo(EMPTY_INFO);
    setSelectedPoi(null);
    setMenuOpen(false);
    setPaused(false);
    setEscCount(0); // using place menu/jumping resets ESC-home counter
    input.interact = false;
    // Signal Player to teleport by setting a one-shot target on window.
    window.__nammaTeleportTo = poi.position.clone();
    if (playing && !document.pointerLockElement) lockPointer();
  }, [playing]);

  const onRouteDone = useCallback((poi) => {
    setRoute(null);
    setRouteStatus('arrived');
    setArrived(poi.label);
    setRouteInfo(EMPTY_INFO);
  }, []);

  const onRouteProgress = useCallback((index, remaining) => {
    setRouteInfo({ index, remaining });
  }, []);

  const onPosition = useCallback((pos) => { playerPos.current.copy(pos); }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.code === 'Escape') {
        if (!playing) return;
        e.preventDefault();
        if (menuOpen) {
          // Menu is open: second consecutive ESC goes home, otherwise count it.
          setEscCount((c) => {
            const next = c + 1;
            if (next >= 2) { goHome(); return 0; }
            return next;
          });
          return;
        }
        // First ESC in POV: freeze + open place menu (no pause screen).
        setEscCount(1);
        openMenu();
      } else if (e.code === 'KeyG') {
        if (route) cancelRoute();
      } else if (e.code === 'KeyE') {
        if (playing && !paused && !menuOpen) input.interact = true;
      }
    };
    const onClick = (e) => {
      if (!playing) return;
      if (e.button !== 0) return;
      if (e.target?.closest?.('.panel, button, input, a, .poi-panel, .poi-open')) return;
      if (menuOpen) return; // menu handles its own clicks
      // Left click stays in POV: resume lock or jump to aimed POI.
      if (paused || !document.pointerLockElement) {
        if (!isTouch) lockPointer();
        setPaused(false);
        return;
      }
      if (document.body.classList.contains('poi-aim')) input.interact = true;
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
    };
  }, [playing, paused, menuOpen, route, cancelRoute, goHome, openMenu]);

  return (
    <ErrorBoundary>
      <Canvas
        dpr={[1, config.maxPixelRatio]}
        camera={{ fov: config.fov, near: 0.05, far: 200, position: [0, 1.6, 0] }}
        gl={{
          antialias: config.render?.antialias ?? true,
          powerPreference: config.render?.powerPreference ?? 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl, scene }) => {
          scene.background = new THREE.Color('#05070d');
          gl.toneMappingExposure = config.render?.toneMappingExposure ?? 1;
          gl.shadowMap.enabled = false;
        }}
      >
        <Suspense fallback={null}>
          <Room onReady={setWorld} />
          <Lights />
        </Suspense>
        {world && (
          <Player
            world={world}
            pois={pois}
            route={route}
            onPosition={onPosition}
            onInteract={navigateTo}
            onRouteProgress={onRouteProgress}
            onRouteDone={onRouteDone}
            onCancelRoute={cancelRoute}
          />
        )}
        {pois.length > 0 && (
          <POIMarkers
            pois={pois}
            activeId={selectedPoi?.id ?? route?.poi?.id}
            hoveredId={hoveredPoi}
            onSelect={navigateTo}
            onHover={setHoveredPoi}
            onMoveTo={navigateTo}
          />
        )}
        {route && <RouteLine route={route} />}
      </Canvas>

      <Overlay
        world={world}
        playing={playing}
        paused={paused && !menuOpen}
        route={route}
        routeStatus={routeStatus}
        routeRemaining={routeInfo.remaining}
        arrived={arrived}
        poiCount={pois.length}
        onStart={start}
      />

      {playing && menuOpen && (
        <SearchPanel
          pois={pois}
          index={searchIndex}
          origin={playerPos.current.clone()}
          selected={selectedPoi}
          onSelect={setSelectedPoi}
          onNavigate={navigateTo}
          onClose={closeMenu}
        />
      )}

      {playing && isTouch && !paused && !menuOpen && <TouchControls />}
    </ErrorBoundary>
  );
}
