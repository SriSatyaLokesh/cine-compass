import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Coordinates } from '../lib/types';
import { useGeolocation } from './useGeolocation';

function installMockGeolocation() {
  let successCb: PositionCallback | null = null;
  let errorCb: PositionErrorCallback | null = null;
  let nextId = 1;

  const watchPosition = vi.fn((onSuccess: PositionCallback, onError?: PositionErrorCallback) => {
    successCb = onSuccess;
    errorCb = onError ?? null;
    return nextId++;
  });
  const clearWatch = vi.fn();

  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { watchPosition, clearWatch },
  });

  return {
    watchPosition,
    clearWatch,
    emitPosition: (lat: number, lng: number) => {
      successCb?.({ coords: { latitude: lat, longitude: lng } } as GeolocationPosition);
    },
    emitError: (code: number, message: string) => {
      errorCb?.({ code, message } as GeolocationPositionError);
    },
    restore: () => {
      if (descriptor) {
        Object.defineProperty(navigator, 'geolocation', descriptor);
      } else {
        delete (navigator as { geolocation?: unknown }).geolocation;
      }
    },
  };
}

describe('useGeolocation', () => {
  let restoreGeo: (() => void) | null = null;

  afterEach(() => {
    cleanup();
    restoreGeo?.();
    restoreGeo = null;
    vi.restoreAllMocks();
  });

  it('locks onto initial GPS coordinates and preserves them across transient timeout (code 3)', () => {
    const geo = installMockGeolocation();
    restoreGeo = geo.restore;

    const { result } = renderHook(() => useGeolocation(null));
    expect(result.current.status).toBe('locating');

    act(() => {
      geo.emitPosition(12.9716, 77.5946);
    });
    expect(result.current).toEqual({
      coords: { lat: 12.9716, lng: 77.5946 },
      source: 'gps',
      status: 'ready',
      retryGps: expect.any(Function),
    });

    act(() => {
      geo.emitError(3, 'Timeout expired');
    });
    expect(result.current.coords).toEqual({ lat: 12.9716, lng: 77.5946 });
    expect(result.current.status).toBe('ready');
    expect(result.current.source).toBe('gps');
  });

  it('clears coords and marks status denied on PERMISSION_DENIED (code 1) and restarts on retryGps', () => {
    const geo = installMockGeolocation();
    restoreGeo = geo.restore;

    const { result } = renderHook(() => useGeolocation(null));

    act(() => {
      geo.emitPosition(12.9716, 77.5946);
    });
    expect(result.current.status).toBe('ready');

    act(() => {
      geo.emitError(1, 'User denied Geolocation');
    });
    expect(result.current).toEqual({
      coords: null,
      source: 'none',
      status: 'denied',
      errorMessage: 'User denied Geolocation',
      retryGps: expect.any(Function),
    });

    act(() => {
      result.current.retryGps();
    });
    expect(result.current.status).toBe('locating');
    expect(geo.clearWatch).toHaveBeenCalledTimes(1);
    expect(geo.watchPosition).toHaveBeenCalledTimes(2);
  });

  it('does not re-run watchPosition when manualCoords object identity changes', () => {
    const geo = installMockGeolocation();
    restoreGeo = geo.restore;

    const { rerender } = renderHook(({ manual }: { manual: Coordinates | null }) => useGeolocation(manual), {
      initialProps: { manual: { lat: 51.5074, lng: -0.1278 } as Coordinates | null },
    });
    expect(geo.watchPosition).not.toHaveBeenCalled();

    rerender({ manual: { lat: 40.7484, lng: -73.9857 } });
    expect(geo.watchPosition).not.toHaveBeenCalled();

    rerender({ manual: null });
    expect(geo.watchPosition).toHaveBeenCalledTimes(1);
  });
});
