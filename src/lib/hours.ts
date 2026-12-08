import opening_hours from 'opening_hours';
import type { Coordinates, OpenStatus } from './types';

/** Evaluates an OSM opening_hours expression at `now` for the given coordinates. */
export function evaluateOpeningHours(
  openingHoursRaw: string | undefined,
  coords: Coordinates,
  now: Date,
): { status: OpenStatus; closesAt?: Date } {
  if (!openingHoursRaw?.trim()) {
    return { status: 'unconfirmed' };
  }

  try {
    const oh = new opening_hours(openingHoursRaw, {
      lat: String(coords.lat),
      lon: String(coords.lng),
      address: { country_code: '', state: '' },
    });

    if (oh.getUnknown(now)) {
      return { status: 'unconfirmed' };
    }
    if (oh.getState(now)) {
      return { status: 'verified_open', closesAt: oh.getNextChange(now) };
    }
    return { status: 'closed' };
  } catch {
    return { status: 'unconfirmed' };
  }
}
