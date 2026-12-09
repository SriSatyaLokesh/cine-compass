import { useCallback, useEffect, useRef, useState } from 'react';
import { stepSmoothedAngle } from '../lib/geo';

export type CompassDeniedReason = 'none' | 'insecure-context' | 'ios-non-safari' | 'blocked';

export interface CompassHeadingState {
  headingDegrees: number | null;
  mode: 'live' | 'north-up';
  needsPermission: boolean;
  permissionDenied: boolean;
  deniedReason: CompassDeniedReason;
  requestPermission: () => Promise<void>;
}

type OrientationPermissionApi = {
  requestPermission?: () => Promise<string>;
};

type CompassOrientationEvent = DeviceOrientationEvent & {
  webkitCompassHeading?: number;
};

const normalizeDegrees = (deg: number): number => ((deg % 360) + 360) % 360;

function hasOrientationPermissionApi(): boolean {
  if (typeof DeviceOrientationEvent === 'undefined') {
    return false;
  }
  return (
    typeof (DeviceOrientationEvent as unknown as OrientationPermissionApi).requestPermission ===
    'function'
  );
}

function detectDeniedReason(): CompassDeniedReason {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return 'insecure-context';
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isNonSafariIos =
    isIos &&
    (/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|FBAN|FBAV|Instagram|Line|MicroMessenger/i.test(ua) ||
      !/Safari/i.test(ua));
  if (isNonSafariIos) {
    return 'ios-non-safari';
  }
  return 'blocked';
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
  const hasPermissionGate = hasOrientationPermissionApi();
  const [permitted, setPermitted] = useState(!hasPermissionGate);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [deniedReason, setDeniedReason] = useState<CompassDeniedReason>('none');
  const [headingDegrees, setHeadingDegrees] = useState<number | null>(null);
  const continuousAngleRef = useRef<number | null>(null);

  // Keep synchronous (non-async) so iOS WebKit preserves transient user activation.
  const requestPermission = useCallback((): Promise<void> => {
    const doe =
      typeof DeviceOrientationEvent !== 'undefined'
        ? (DeviceOrientationEvent as unknown as OrientationPermissionApi)
        : undefined;
    if (!doe || typeof doe.requestPermission !== 'function') {
      setPermitted(true);
      setPermissionDenied(false);
      setDeniedReason('none');
      return Promise.resolve();
    }

    try {
      return Promise.resolve(doe.requestPermission())
        .then((result) => {
          if (result === 'granted') {
            const dme =
              typeof DeviceMotionEvent !== 'undefined'
                ? (DeviceMotionEvent as unknown as OrientationPermissionApi)
                : undefined;
            if (dme && typeof dme.requestPermission === 'function') {
              void Promise.resolve(dme.requestPermission()).catch(() => undefined);
            }
            setPermitted(true);
            setPermissionDenied(false);
            setDeniedReason('none');
          } else {
            setPermitted(false);
            setPermissionDenied(true);
            setDeniedReason(detectDeniedReason());
          }
        })
        .catch(() => {
          setPermitted(false);
          setPermissionDenied(true);
          setDeniedReason(detectDeniedReason());
        });
    } catch {
      setPermitted(false);
      setPermissionDenied(true);
      setDeniedReason(detectDeniedReason());
      return Promise.resolve();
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
    deniedReason,
    requestPermission,
  };
}
