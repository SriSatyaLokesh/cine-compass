import type { Coordinates } from './types';

const EARTH_RADIUS_METERS = 6371000;
const WALK_METERS_PER_MINUTE = 70;
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

const toRad = (deg: number): number => (deg * Math.PI) / 180;
const normalizeAngle = (deg: number): number => ((deg % 360) + 360) % 360;

/** Computes great-circle distance in meters using the haversine formula. */
export function haversineDistanceMeters(from: Coordinates, to: Coordinates): number {
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);
  const a =
    sinHalfLat * sinHalfLat +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * sinHalfLng * sinHalfLng;
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Computes initial forward azimuth in degrees normalized to [0, 360). */
export function calculateBearingDegrees(from: Coordinates, to: Coordinates): number {
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return normalizeAngle((Math.atan2(y, x) * 180) / Math.PI);
}

/** Returns the signed shortest turn in [-180, 180) from currentDeg to targetDeg. */
export function shortestAngleDelta(currentDeg: number, targetDeg: number): number {
  const current = normalizeAngle(currentDeg);
  const target = normalizeAngle(targetDeg);
  return ((target - current + 540) % 360) - 180;
}

/** Advances a continuous compass angle toward targetDeg without 0/360 wrap spin. */
export function stepSmoothedAngle(currentContinuousDeg: number, targetDeg: number): number {
  return currentContinuousDeg + shortestAngleDelta(currentContinuousDeg, targetDeg);
}

/** Estimates walking time in minutes at ~70 m/min (minimum 1 min). */
export function estimateWalkMinutes(distanceMeters: number): number {
  return Math.max(1, Math.ceil(distanceMeters / WALK_METERS_PER_MINUTE));
}

/** Estimates cinema arrival buffer in minutes (minimum 10 min). */
export function cinemaArrivalBufferMinutes(distanceMeters: number): number {
  return Math.max(10, estimateWalkMinutes(distanceMeters));
}

/** Formats meters (< 1000) or kilometers (1 decimal place). */
export function formatDistance(distanceMeters: number): string {
  return distanceMeters < 1000
    ? `${Math.round(distanceMeters)} m`
    : `${(Math.round(distanceMeters / 100) / 10).toFixed(1)} km`;
}

/** Maps a bearing in degrees to an 8-point cardinal direction. */
export function cardinalDirection(bearingDeg: number): string {
  return CARDINALS[Math.round(normalizeAngle(bearingDeg) / 45) % CARDINALS.length];
}

/** Builds external walking/directions URLs for Google Maps and Apple Maps. */
export function buildMapsUrls(
  coords: Coordinates,
  label?: string,
): { googleMapsUrl: string; appleMapsUrl: string } {
  void label;
  const dest = encodeURIComponent(`${coords.lat},${coords.lng}`);
  return {
    googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${dest}`,
    appleMapsUrl: `https://maps.apple.com/?daddr=${dest}`,
  };
}
