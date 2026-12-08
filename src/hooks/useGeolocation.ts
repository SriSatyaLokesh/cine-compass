import { useEffect, useState } from 'react';
import type { Coordinates } from '../lib/types';

export interface GeolocationState {
  coords: Coordinates | null;
  source: 'gps' | 'manual' | 'none';
  status: 'locating' | 'ready' | 'denied' | 'unavailable';
  errorMessage?: string;
}

const GEOLOCATION_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 5000,
  timeout: 15000,
};

/** Tracks device GPS coordinates via watchPosition unless overridden by manual coordinates. */
export function useGeolocation(manualCoords: Coordinates | null): GeolocationState {
  const hasGeolocation = typeof navigator !== 'undefined' && 'geolocation' in navigator;

  const [gpsState, setGpsState] = useState<GeolocationState>({
    coords: null,
    source: 'none',
    status: 'locating',
  });

  const useGps = manualCoords === null;

  useEffect(() => {
    if (!useGps || !hasGeolocation) {
      return;
    }

    const geolocation = navigator.geolocation;
    const watchId = geolocation.watchPosition(
      (position) => {
        setGpsState({
          coords: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          },
          source: 'gps',
          status: 'ready',
        });
      },
      (error) => {
        setGpsState((prev) =>
          error.code !== 1 && prev.coords !== null
            ? { ...prev, status: 'ready' }
            : {
                coords: null,
                source: 'none',
                status: error.code === 1 ? 'denied' : 'unavailable',
                errorMessage: error.message,
              },
        );
      },
      GEOLOCATION_OPTIONS,
    );

    return () => {
      geolocation.clearWatch(watchId);
    };
  }, [useGps, hasGeolocation]);

  if (manualCoords !== null) {
    return {
      coords: manualCoords,
      source: 'manual',
      status: 'ready',
    };
  }

  if (!hasGeolocation) {
    return {
      coords: null,
      source: 'none',
      status: 'unavailable',
      errorMessage: 'Geolocation is unavailable in this browser.',
    };
  }

  return gpsState;
}
