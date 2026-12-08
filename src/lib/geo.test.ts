import { describe, expect, it } from 'vitest';
import {
  buildMapsUrls,
  calculateBearingDegrees,
  cardinalDirection,
  cinemaArrivalBufferMinutes,
  estimateWalkMinutes,
  formatDistance,
  haversineDistanceMeters,
  shortestAngleDelta,
  stepSmoothedAngle,
} from './geo';

describe('geo & compass math', () => {
  it('computes haversine distance accurately', () => {
    const d = haversineDistanceMeters({ lat: 40.7484, lng: -73.9857 }, { lat: 40.758, lng: -73.9855 });
    expect(d).toBeGreaterThan(1050);
    expect(d).toBeLessThan(1090);
  });

  it('computes cardinal forward bearings (0=N, 90=E, 180=S, 270=W)', () => {
    expect(calculateBearingDegrees({ lat: 10, lng: 20 }, { lat: 11, lng: 20 })).toBeCloseTo(0, 1);
    expect(calculateBearingDegrees({ lat: 0, lng: 20 }, { lat: 0, lng: 21 })).toBeCloseTo(90, 1);
    expect(calculateBearingDegrees({ lat: 10, lng: 20 }, { lat: 9, lng: 20 })).toBeCloseTo(180, 1);
    expect(calculateBearingDegrees({ lat: 0, lng: 20 }, { lat: 0, lng: 19 })).toBeCloseTo(270, 1);
  });

  it('wraps 359 <-> 0 via shortest delta without spinning backward', () => {
    expect(shortestAngleDelta(355, 5)).toBe(10);
    expect(shortestAngleDelta(5, 355)).toBe(-10);
    expect(stepSmoothedAngle(355, 5)).toBe(365);
    expect(stepSmoothedAngle(365, 355)).toBe(355);
  });

  it('calculates walk minutes, cinema buffer, formatted distance, cardinals, and map URLs', () => {
    expect(estimateWalkMinutes(350)).toBe(5);
    expect(cinemaArrivalBufferMinutes(350)).toBe(10);
    expect(cinemaArrivalBufferMinutes(2000)).toBe(29);
    expect(formatDistance(420)).toBe('420 m');
    expect(formatDistance(1450)).toBe('1.5 km');
    expect(cardinalDirection(135)).toBe('SE');
    const urls = buildMapsUrls({ lat: 12.97, lng: 77.59 }, 'Rex');
    expect(urls.googleMapsUrl).toContain('destination=12.97%2C77.59');
    expect(urls.appleMapsUrl).toContain('daddr=12.97%2C77.59');
  });
});
