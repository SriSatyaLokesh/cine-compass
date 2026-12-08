import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCompassHeading } from './useCompassHeading';

describe('useCompassHeading', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to north-up mode when no sensor events arrive', () => {
    const { result } = renderHook(() => useCompassHeading());
    expect(result.current.mode).toBe('north-up');
    expect(result.current.headingDegrees).toBeNull();
  });

  it('ignores iOS webkitCompassHeading -1 sentinel without activating live mode', () => {
    const { result } = renderHook(() => useCompassHeading());

    act(() => {
      const evt = new Event('deviceorientation') as Event & { webkitCompassHeading?: number };
      evt.webkitCompassHeading = -1;
      window.dispatchEvent(evt);
    });

    expect(result.current.mode).toBe('north-up');
    expect(result.current.headingDegrees).toBeNull();
  });

  it('switches to live mode on iOS webkitCompassHeading and Android deviceorientationabsolute', () => {
    const { result } = renderHook(() => useCompassHeading());

    act(() => {
      const evt = new Event('deviceorientation') as Event & { webkitCompassHeading?: number };
      evt.webkitCompassHeading = 90;
      window.dispatchEvent(evt);
    });
    expect(result.current.mode).toBe('live');
    expect(result.current.headingDegrees).toBe(90);

    act(() => {
      const absEvt = new Event('deviceorientationabsolute') as Event & { alpha?: number; absolute?: boolean };
      absEvt.alpha = 270; // 360 - 270 = 90
      absEvt.absolute = true;
      window.dispatchEvent(absEvt);
    });
    expect(result.current.headingDegrees).toBe(90);
  });

  it('handles iOS requestPermission granted and denied states', async () => {
    const requestPermission = vi.fn().mockResolvedValueOnce('denied').mockResolvedValueOnce('granted');
    const original = window.DeviceOrientationEvent;
    Object.defineProperty(window, 'DeviceOrientationEvent', {
      configurable: true,
      value: { requestPermission },
    });

    try {
      const { result } = renderHook(() => useCompassHeading());
      expect(result.current.needsPermission).toBe(true);
      expect(result.current.permissionDenied).toBe(false);

      await act(async () => {
        await result.current.requestPermission();
      });
      expect(result.current.permissionDenied).toBe(true);
      expect(result.current.needsPermission).toBe(true);

      await act(async () => {
        await result.current.requestPermission();
      });
      expect(result.current.permissionDenied).toBe(false);
      expect(result.current.needsPermission).toBe(false);
    } finally {
      Object.defineProperty(window, 'DeviceOrientationEvent', {
        configurable: true,
        value: original,
      });
    }
  });
});
