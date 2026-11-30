import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import config from '../config';
import { input } from './input';
import { bestYaw, createPlayerState, findSpawn, stepPlayer } from './movement';

const _to = new THREE.Vector3();
const _dir = new THREE.Vector3();

const MOVEMENT_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const hasManualInput = () => MOVEMENT_KEYS.some((code) => input.keys.has(code))
  || Math.abs(input.moveX) > 0.08 || Math.abs(input.moveY) > 0.08;

function tagUnderCrosshair(camera, pois) {
  camera.getWorldDirection(_dir);
  let best = null;
  let bestScore = -Infinity;
  for (const poi of pois) {
    // Check against tag body points so aiming at label/stem/ring counts.
    const targets = [0.05, 0.45, 0.9, 1.1].map((y) => _to.set(poi.position.x, poi.position.y + y, poi.position.z).clone());
    for (const target of targets) {
      const vec = target.sub(camera.position);
      const distance = vec.length();
      if (distance < 0.4 || distance > 18) continue;
      const dot = _dir.dot(vec.divideScalar(distance));
      if (dot < 0.965) continue;
      const score = dot - distance * 0.002;
      if (score > bestScore) { bestScore = score; best = poi; }
    }
  }
  return best;
}

function remainingDistance(points, index, pos) {
  let total = 0;
  let prev = pos;
  for (let i = index; i < points.length; i++) {
    total += prev.distanceTo(points[i]);
    prev = points[i];
  }
  return total;
}

/** First-person walker: a capsule that collides with the room mesh. No jump, no flying. */
export default function Player({
  world, pois = [], route, onPosition, onInteract,
  onRouteProgress, onRouteDone, onCancelRoute,
}) {
  const camera = useThree((s) => s.camera);
  const state = useRef(createPlayerState());
  const bob = useRef(0);
  const nav = useRef(null);
  const hudTimer = useRef(0);
  const aimed = useRef(null);
  const cfg = useMemo(() => ({ ...config.player }), []);

  useEffect(() => {
    nav.current = route ? { route, index: 0 } : null;
    hudTimer.current = 0;
  }, [route]);

  const respawn = (faceOpen) => {
    const s = state.current;
    s.pos.copy(findSpawn(world, cfg.height, config.spawn));
    s.floorY = s.pos.y;
    s.vel.set(0, 0, 0);
    s.hx = 0;
    s.hz = 0;
    if (nav.current) { nav.current = null; onCancelRoute?.(); }
    if (faceOpen) {
      input.yaw = bestYaw(world, s.pos, cfg.eye);
      input.pitch = 0;
    }
  };

  useEffect(() => {
    camera.rotation.order = 'YXZ';
    respawn(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = state.current;

    if (input.respawn) { input.respawn = false; respawn(false); }

    // One-shot teleport requested by UI (skip route, jump directly to POI).
    if (window.__nammaTeleportTo) {
      s.pos.copy(window.__nammaTeleportTo);
      s.vel.set(0, 0, 0);
      s.hx = 0;
      s.hz = 0;
      if (nav.current) { nav.current = null; onCancelRoute?.(); }
      window.__nammaTeleportTo = null;
      onPosition?.(s.pos);
    }

    let wishX = 0;
    let wishZ = 0;
    let speed = 0;
    const k = input.keys;

    // Manual walking always wins: it immediately cancels an active route.
    if (nav.current && hasManualInput()) {
      nav.current = null;
      onCancelRoute?.();
    }

    if (nav.current && input.active) {
      const { route: activeRoute } = nav.current;
      const points = activeRoute.points;
      let target = points[nav.current.index];
      let dx = target.x - s.pos.x;
      let dz = target.z - s.pos.z;
      let distance = Math.hypot(dx, dz);
      const isLast = nav.current.index >= points.length - 1;

      if (distance < (isLast ? config.nav.arriveRadius : config.nav.waypointRadius)) {
        if (isLast) {
          nav.current = null;
          onRouteDone?.(activeRoute.poi);
        } else {
          nav.current.index++;
          target = points[nav.current.index];
          dx = target.x - s.pos.x;
          dz = target.z - s.pos.z;
          distance = Math.hypot(dx, dz);
        }
      }

      if (nav.current) {
        if (distance > 1e-4) { wishX = dx / distance; wishZ = dz / distance; }
        speed = (k.has('ShiftLeft') || k.has('ShiftRight') || input.sprint)
          ? cfg.run * 0.7 : config.nav.speed;

        // Auto-face the route unless the player looked around very recently.
        if (performance.now() - input.lastLookAt > config.nav.lookHoldMs) {
          const desired = Math.atan2(-wishX, -wishZ);
          const turn = Math.atan2(Math.sin(desired - input.yaw), Math.cos(desired - input.yaw));
          const factor = Math.min(1, dt * config.nav.turnSpeed);
          input.yaw += turn * factor;
          input.pitch += (0 - input.pitch) * Math.min(1, dt * 2);
        }
      }
    } else if (input.active) {
      let fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + input.moveY;
      let side = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + input.moveX;
      const len = Math.hypot(fwd, side);
      if (len > 1) { fwd /= len; side /= len; }
      const sin = Math.sin(input.yaw);
      const cos = Math.cos(input.yaw);
      wishX = -sin * fwd + cos * side;
      wishZ = -cos * fwd - sin * side;
      speed = (k.has('ShiftLeft') || k.has('ShiftRight') || input.sprint) ? cfg.run : cfg.walk;
    }

    const fell = stepPlayer(world, s, wishX, wishZ, speed, dt, cfg);
    if (fell) respawn(false);
    onPosition?.(s.pos);

    hudTimer.current += dt;
    if (hudTimer.current >= 0.25) {
      hudTimer.current = 0;
      if (nav.current) {
        onRouteProgress?.(nav.current.index, remainingDistance(nav.current.route.points, nav.current.index, s.pos));
      }
    }

    // Highlight crosshair dot when aiming at a POI.
  const aimedPoi = input.active && pois.length ? tagUnderCrosshair(camera, pois) : null;
  const aimedId = aimedPoi?.id ?? null;
  if (aimed.current !== aimedId) {
    aimed.current = aimedId;
    document.body.classList.toggle('poi-aim', !!aimedId);
  }

  if (input.interact) {
    input.interact = false;
    if (aimedPoi) {
      // Teleport-style assist: skip walk and jump to the selected POI point.
      s.pos.copy(aimedPoi.position);
      s.vel.set(0, 0, 0);
      s.hx = 0;
      s.hz = 0;
      if (nav.current) { nav.current = null; onCancelRoute?.(); }
      onPosition?.(s.pos);
      onRouteDone?.(aimedPoi);
    }
  }

    let bobY = 0;
    if (config.headBob && s.onGround) {
      const velocity = Math.hypot(s.hx, s.hz);
      bob.current += velocity * dt * 2.4;
      bobY = Math.sin(bob.current) * 0.018 * Math.min(1, velocity / cfg.walk);
    }
    camera.position.set(s.pos.x, s.pos.y + cfg.eye + bobY, s.pos.z);
    camera.rotation.set(input.pitch, input.yaw, 0);
  });

  return null;
}
