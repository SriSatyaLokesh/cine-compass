import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { RankedTarget } from '../lib/types';
import { CompassDial } from './CompassDial';

const sampleTarget: RankedTarget = {
  venue: {
    osmId: 'node/1',
    name: 'North Star Cinema',
    mode: 'cinema',
    coords: { lat: 40.76, lng: -73.9857 },
  },
  distanceMeters: 250,
  bearingDegrees: 359.6,
  walkMinutes: 4,
  openStatus: 'unconfirmed',
};

describe('CompassDial', () => {
  it('wraps rounded bearing 359.6° to 0° N instead of 360° N and counter-rotates cardinals via CSS', () => {
    const { container } = render(<CompassDial target={sampleTarget} />);

    expect(screen.getByText('0° N')).toBeInTheDocument();

    act(() => {
      const evt = new Event('deviceorientation') as Event & { webkitCompassHeading?: number };
      evt.webkitCompassHeading = 90;
      window.dispatchEvent(evt);
    });

    const rose = container.querySelector('.compass-rose') as HTMLElement;
    const northLabel = container.querySelector('.compass-cardinal--north') as HTMLElement;
    expect(northLabel).not.toHaveAttribute('transform');
    expect(rose.style.transform).toBe('rotate(-90deg)');
    expect(northLabel.style.transform).toBe('rotate(90deg)');
  });

  it('prompts to tap below when compass permission is needed', () => {
    const original = window.DeviceOrientationEvent;
    Object.defineProperty(window, 'DeviceOrientationEvent', {
      configurable: true,
      value: { requestPermission: vi.fn().mockResolvedValue('granted') },
    });

    try {
      render(<CompassDial target={sampleTarget} />);
      expect(screen.getByText('Tap below to enable live phone compass')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /enable live compass/i })).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, 'DeviceOrientationEvent', {
        configurable: true,
        value: original,
      });
    }
  });

  it('shows actionable guidance instead of false decline message when permission is blocked', async () => {
    const requestPermission = vi.fn().mockResolvedValue('denied');
    const original = window.DeviceOrientationEvent;
    Object.defineProperty(window, 'DeviceOrientationEvent', {
      configurable: true,
      value: { requestPermission },
    });

    try {
      render(<CompassDial target={sampleTarget} />);
      fireEvent.click(screen.getByRole('button', { name: /enable live compass/i }));
      expect(await screen.findByText(/allow motion & orientation in safari settings/i)).toBeInTheDocument();
      expect(requestPermission).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'DeviceOrientationEvent', {
        configurable: true,
        value: original,
      });
    }
  });
});
