import { useCallback, useEffect, useRef, useState } from 'react';
import { stepSmoothedAngle } from '../lib/geo';

export interface CompassHeadingState {
  headingDegrees: number | null;
  mode: 'live' | 'north-up';
  needsPermission: boolean;
  permissionDenied: boolean;
  requestPermission: () => Promise<void>;
}

type OrientationPermissionApi = {
  requestPermission?: () => Promise<string>;
};

type CompassOrientationEvent = DeviceOrientationEvent & {
  webkitCompassHeading?: number;
};

const normalizeDegrees = (deg: number): number => ((deg % 360) + 360) % 360;

function getRequestPermissionFn(): (() => Promise<string>) | undefined {
  if (typeof DeviceOrientationEvent === 'undefined') {
    return undefined;
  }
  const fn = (DeviceOrientationEvent as unknown as OrientationPermissionApi).requestPermission;
  return typeof fn === 'function' ? fn.bind(DeviceOrientationEvent) : undefined;
}

function extractCompassHeading(event: CompassOrientationEvent): number | null {
  let rawHeading: number | null = null;

  if (
    typeof event.webkitCompassHeading === 'number' &&
    Number.isFinite(event.webkitCompassHeading) &&
    event.webkitCompassHeading >= 0
  ) {
    rawHeading = event.webkitCompassHeading;
  } else if (
    (event.type === 'deviceorientationabsolute' || event.absolute === true) &&
    typeof event.alpha === 'number' &&
    Number.isFinite(event.alpha)
  ) {
    rawHeading = 360 - event.alpha;
  }

  if (rawHeading === null) {
    return null;
  }

  const screenAngle =
    typeof window !== 'undefined' ? (window.screen?.orientation?.angle ?? 0) : 0;
  return normalizeDegrees(rawHeading + screenAngle);
}

/** Tracks cross-platform compass heading in [0, 360), defaulting to north-up until sensor data arrives. */
export function useCompassHeading(): CompassHeadingState {
  const hasPermissionGate = getRequestPermissionFn() !== undefined;
  const [permitted, setPermitted] = useState(!hasPermissionGate);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [headingDegrees, setHeadingDegrees] = useState<number | null>(null);
  const continuousAngleRef = useRef<number | null>(null);

  const requestPermission = useCallback(async () => {
    const requestFn = getRequestPermissionFn();
    if (!requestFn) {
      setPermitted(true);
      setPermissionDenied(false);
      return;
    }

    try {
      const result = await requestFn();
      if (result === 'granted') {
        setPermitted(true);
        setPermissionDenied(false);
      } else {
        setPermitted(false);
        setPermissionDenied(true);
      }
    } catch {
      setPermitted(false);
      setPermissionDenied(true);
    }
  }, []);

  useEffect(() => {
    if (!permitted || typeof window === 'undefined') {
      return;
    }

    const handleOrientation = (event: Event) => {
      const nextTarget = extractCompassHeading(event as CompassOrientationEvent);
      if (nextTarget === null) {
        return;
      }

      continuousAngleRef.current =
        continuousAngleRef.current === null
          ? nextTarget
          : stepSmoothedAngle(continuousAngleRef.current, nextTarget);

      setHeadingDegrees(normalizeDegrees(continuousAngleRef.current));
    };

    window.addEventListener('deviceorientationabsolute', handleOrientation);
    window.addEventListener('deviceorientation', handleOrientation);

    return () => {
      window.removeEventListener('deviceorientationabsolute', handleOrientation);
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, [permitted]);

  return {
    headingDegrees,
    mode: headingDegrees === null ? 'north-up' : 'live',
    needsPermission: !permitted,
    permissionDenied,
    requestPermission,
  };
}
