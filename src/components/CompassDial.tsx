import { useEffect, useState } from 'react';
import { useCompassHeading } from '../hooks/useCompassHeading';
import { cardinalDirection, formatDistance, stepSmoothedAngle } from '../lib/geo';
import type { RankedTarget } from '../lib/types';

interface CompassDialProps {
  target: RankedTarget | null;
  isLoading?: boolean;
}

const MAJOR_TICKS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330] as const;
const CARDINAL_POINTS = [
  { letter: 'N', x: 120, y: 31, north: true },
  { letter: 'E', x: 209, y: 120, north: false },
  { letter: 'S', x: 120, y: 209, north: false },
  { letter: 'W', x: 31, y: 120, north: false },
] as const;

/** Precision pocket compass dial with machined bezel, rotating rose, and smoothed target needle. */
export function CompassDial({ target, isLoading = false }: CompassDialProps) {
  const compass = useCompassHeading();
  const isLive = compass.mode === 'live' && compass.headingDegrees !== null;
  const heading = compass.headingDegrees ?? 0;

  const rawDialTarget = isLive ? (360 - heading) % 360 : 0;
  const rawNeedleTarget = target
    ? isLive
      ? (target.bearingDegrees - heading + 360) % 360
      : target.bearingDegrees
    : 0;

  const [angles, setAngles] = useState<{ dial: number; needle: number }>(() => ({
    dial: rawDialTarget,
    needle: rawNeedleTarget,
  }));

  useEffect(() => {
    setAngles((prev) => ({
      dial: stepSmoothedAngle(prev.dial, rawDialTarget),
      needle: stepSmoothedAngle(prev.needle, rawNeedleTarget),
    }));
  }, [rawDialTarget, rawNeedleTarget]);

  const statusText = isLive
    ? 'Live compass active'
    : compass.needsPermission
      ? 'Tap below to enable live phone compass'
      : 'North-Up Mode (no phone compass detected)';

  return (
    <section className="compass-stage" aria-label="Compass navigation dial">
      <div className="compass-bezel">
        <div className="compass-well">
          <div className="compass-graduations" aria-hidden="true" />

          <div className="compass-rose" style={{ transform: `rotate(${angles.dial}deg)` }}>
            <svg className="compass-rose-svg" viewBox="0 0 240 240" aria-hidden="true">
              <circle className="compass-ring-track" cx="120" cy="120" r="106" />
              {MAJOR_TICKS.map((deg) => (
                <line
                  key={deg}
                  className="compass-tick-major"
                  x1="120"
                  y1="10"
                  x2="120"
                  y2="19"
                  transform={`rotate(${deg} 120 120)`}
                />
              ))}
              {CARDINAL_POINTS.map((pt) => (
                <text
                  key={pt.letter}
                  className={pt.north ? 'compass-cardinal compass-cardinal--north' : 'compass-cardinal'}
                  x={pt.x}
                  y={pt.y}
                  style={{
                    transform: `rotate(${-angles.dial}deg)`,
                    transformOrigin: `${pt.x}px ${pt.y}px`,
                  }}
                >
                  {pt.letter}
                </text>
              ))}
            </svg>
          </div>

          {target ? (
            <div className="compass-needle-layer" style={{ transform: `rotate(${angles.needle}deg)` }}>
              <svg className="compass-needle-svg" viewBox="0 0 240 240" aria-hidden="true">
                <polygon className="compass-needle-pointer" points="120,6 130,34 120,28 110,34" />
                <line className="compass-needle-tail" x1="120" y1="214" x2="120" y2="230" />
              </svg>
            </div>
          ) : null}

          <div className="compass-hub">
            {target ? (
              <>
                <span className="telemetry-distance">{formatDistance(target.distanceMeters)}</span>
                <div className="telemetry-row">
                  <span className="telemetry-reading">
                    {Math.round(target.bearingDegrees) % 360}° {cardinalDirection(target.bearingDegrees)}
                  </span>
                  <span className="telemetry-eta">{target.walkMinutes} min walk</span>
                </div>
              </>
            ) : (
              <span className="telemetry-empty">{isLoading ? 'Scanning' : 'No target'}</span>
            )}
          </div>
        </div>
      </div>

      <div className="compass-controls">
        <p className="compass-mode-pill" role="status">
          {statusText}
        </p>

        {compass.needsPermission ? (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void compass.requestPermission()}
          >
            Enable Live Compass
          </button>
        ) : null}

        {compass.permissionDenied ? (
          <p className="compass-hint">
            {compass.deniedReason === 'insecure-context'
              ? 'Live compass requires HTTPS. Open the https:// site on your phone.'
              : compass.deniedReason === 'ios-non-safari'
                ? 'iOS blocks compass prompts in this browser. Open in Safari for live compass, or use North-Up bearing.'
                : 'Browser blocked compass access without prompting. Allow Motion & Orientation in Safari Settings, or tap Enable Live Compass to retry.'}
          </p>
        ) : null}
      </div>
    </section>
  );
}
