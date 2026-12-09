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
      expect(result.current.deniedReason).toBe('blocked');
      expect(result.current.needsPermission).toBe(true);

      await act(async () => {
        await result.current.requestPermission();
      });
      expect(result.current.permissionDenied).toBe(false);
      expect(result.current.deniedReason).toBe('none');
      expect(result.current.needsPermission).toBe(false);
    } finally {
      Object.defineProperty(window, 'DeviceOrientationEvent', {
        configurable: true,
        value: original,
      });
    }
  });

  it('detects Chrome on iOS and insecure contexts when compass permission fails', async () => {
    const requestPermission = vi.fn().mockResolvedValue('denied');
    const originalDoe = window.DeviceOrientationEvent;
    const uaSpy = vi
      .spyOn(navigator, 'userAgent', 'get')
      .mockReturnValue(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1',
      );
    Object.defineProperty(window, 'DeviceOrientationEvent', {
      configurable: true,
      value: { requestPermission },
    });

    try {
      const { result } = renderHook(() => useCompassHeading());
      await act(async () => {
        await result.current.requestPermission();
      });
      expect(result.current.permissionDenied).toBe(true);
      expect(result.current.deniedReason).toBe('ios-non-safari');
    } finally {
      uaSpy.mockRestore();
      Object.defineProperty(window, 'DeviceOrientationEvent', {
        configurable: true,
        value: originalDoe,
      });
    }
  });
});
