import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CompassDial } from './CompassDial';

describe('CompassDial', () => {
  it('wraps rounded bearing 359.6° to 0° N instead of 360° N', () => {
    render(
      <CompassDial
        target={{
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
        }}
        compass={{
          mode: 'north-up',
          headingDegrees: null,
          needsPermission: false,
          permissionDenied: false,
          requestPermission: async () => {},
        }}
      />,
    );

    expect(screen.getByText('0° N')).toBeInTheDocument();
  });
});
