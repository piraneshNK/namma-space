import { useProgress } from '@react-three/drei';
import config from '../config';
import { isTouch } from '../game/input';

export default function Overlay({
  world, playing, paused, route, routeStatus, routeRemaining, arrived, poiCount, onStart,
}) {
  const { progress } = useProgress();
  const credit = config.credit;

  if (!world) {
    return (
      <div className="panel center">
        <h1>Namma Space</h1>
        <div className="bar"><div style={{ width: `${Math.max(4, progress)}%` }} /></div>
        <p className="dim">Loading room… {Math.round(progress)}%</p>
      </div>
    );
  }

  if (playing) {
    return (
      <>
        {!paused && <div className="cross" />}
        {route && routeStatus === 'walking' && (
          <div className="route-hud">
            <span className="route-pulse" />
            Moving to <strong>{route.poi.label}</strong> · {routeRemaining.toFixed(1)} m left · <kbd>G</kbd> to stop
          </div>
        )}
        {routeStatus === 'arrived' && arrived && (
          <div className="route-hud arrived">Arrived at <strong>{arrived}</strong></div>
        )}
        {routeStatus === 'no-route' && (
          <div className="route-hud failed">No clear route found — try another tagged place.</div>
        )}
        {paused && (
          <div className="panel center" style={{ cursor: 'default' }}>
            <h1>Paused</h1>
            <p className="dim">Cursor is free. Click to return to POV.</p>
            <p className="keys">Press <kbd>Esc</kbd> again to go back to home</p>
          </div>
        )}
        {!isTouch && !paused && (
          <div className="hint">Left click tag to jump · Esc cursor · Esc again home · R respawn · L lighting</div>
        )}
      </>
    );
  }

  return (
    <div className="panel center" onClick={onStart}>
      <h1>Namma Space</h1>
      <p className="dim">You are standing inside the room. Walk around – you can’t leave it.</p>
      <button className="go">{isTouch ? 'Tap to enter' : 'Click to enter'}</button>
      <p className="keys">
        {isTouch
          ? 'Left thumb: walk (push to the edge to run) · Right thumb: look'
          : 'W A S D / arrows: walk · Mouse: look · Shift: run · Tab: find a tagged place · E: jump to tag you are looking at · R: respawn · L: lighting'}
      </p>
      {poiCount > 0 && <p className="tiny poi-ready">{poiCount} tagged places indexed · searchable and walkable</p>}
      <p className="tiny dim">
        Room {world.size.x.toFixed(1)} × {world.size.z.toFixed(1)} × {world.size.y.toFixed(1)} m
        {world.scale !== 1 ? ` · scaled ×${world.scale.toFixed(2)}` : ''}
      </p>
      {credit && (
        <p className="tiny dim">
          “{credit.title}” by <a href={credit.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{credit.author}</a>, {credit.license}
        </p>
      )}
    </div>
  );
}
