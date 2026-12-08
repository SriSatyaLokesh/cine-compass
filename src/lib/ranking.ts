import {
  calculateBearingDegrees,
  cinemaArrivalBufferMinutes,
  estimateWalkMinutes,
  haversineDistanceMeters,
} from './geo';
import { evaluateOpeningHours } from './hours';
import type { Coordinates, RankedTarget, Screening, Venue } from './types';

const MAX_LOOKAHEAD_MS = 6 * 60 * 60_000;

function computeTargetBase(
  venue: Venue,
  coords: Coordinates,
  now: Date,
): Pick<RankedTarget, 'venue' | 'distanceMeters' | 'bearingDegrees' | 'walkMinutes' | 'openStatus' | 'closesAt'> {
  const distanceMeters = haversineDistanceMeters(coords, venue.coords);
  const bearingDegrees = calculateBearingDegrees(coords, venue.coords);
  const walkMinutes = estimateWalkMinutes(distanceMeters);
  const { status: openStatus, closesAt } = evaluateOpeningHours(
    venue.openingHoursRaw,
    venue.coords,
    now,
  );
  return { venue, distanceMeters, bearingDegrees, walkMinutes, openStatus, closesAt };
}

/** Filters out closed bars/liquor venues and ranks verified-open ahead of unconfirmed by distance. */
export function rankDrinkTargets(
  venues: Venue[],
  coords: Coordinates,
  now: Date,
): RankedTarget[] {
  const openTier = (status: RankedTarget['openStatus']): number =>
    status === 'verified_open' ? 0 : 1;

  return venues
    .map((venue) => computeTargetBase(venue, coords, now))
    .filter((target) => target.openStatus !== 'closed')
    .sort((a, b) => {
      const tierDiff = openTier(a.openStatus) - openTier(b.openStatus);
      return tierDiff !== 0 ? tierDiff : a.distanceMeters - b.distanceMeters;
    });
}

/** Filters cinemas to those with a catchable screening after travel buffer and ranks by distance. */
export function rankCinemaTargets(
  venues: Venue[],
  showtimesById: Record<string, { screenings: Screening[]; source: 'live' | 'simulated' }>,
  coords: Coordinates,
  now: Date,
): RankedTarget[] {
  const ranked: RankedTarget[] = [];

  for (const venue of venues) {
    const showtimes = showtimesById[venue.osmId];
    if (!showtimes) continue;

    const base = computeTargetBase(venue, coords, now);
    const travelBufferMinutes = cinemaArrivalBufferMinutes(base.distanceMeters);
    const cutoffMs = now.getTime() + travelBufferMinutes * 60_000;
    const maxStartMs = now.getTime() + MAX_LOOKAHEAD_MS;

    let nextScreening: Screening | undefined;
    for (const screening of showtimes.screenings) {
      const startMs = screening.startTime.getTime();
      if (
        startMs >= cutoffMs &&
        startMs <= maxStartMs &&
        (!nextScreening || startMs < nextScreening.startTime.getTime())
      ) {
        nextScreening = screening;
      }
    }

    if (!nextScreening) continue;

    ranked.push({
      ...base,
      nextScreening,
      travelBufferMinutes,
      showtimeSource: showtimes.source,
    });
  }

  return ranked.sort((a, b) => a.distanceMeters - b.distanceMeters);
}
