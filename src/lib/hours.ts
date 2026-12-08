import opening_hours, { type nominatim_object } from 'opening_hours';
import type { Coordinates, OpenStatus } from './types';

const SOLAR_TIME_RE = /\b(sunrise|sunset|dawn|dusk)\b/i;

function evalWithNominatim(
  openingHoursRaw: string,
  nominatim: nominatim_object | null,
  now: Date,
): { status: OpenStatus; closesAt?: Date } {
  const oh = new opening_hours(openingHoursRaw, nominatim);
  if (oh.getUnknown(now)) {
    return { status: 'unconfirmed' };
  }
  if (oh.getState(now)) {
    return { status: 'verified_open', closesAt: oh.getNextChange(now) };
  }
  return { status: 'closed' };
}

/** Evaluates an OSM opening_hours expression at `now` for the given coordinates. */
export function evaluateOpeningHours(
  openingHoursRaw: string | undefined,
  coords: Coordinates,
  now: Date,
): { status: OpenStatus; closesAt?: Date } {
  if (!openingHoursRaw?.trim()) {
    return { status: 'unconfirmed' };
  }

  // Pass null unless solar keywords need coordinates, avoiding library holiday-table errors on PH/SH.
  const nominatim: nominatim_object | null = SOLAR_TIME_RE.test(openingHoursRaw)
    ? { lat: String(coords.lat), lon: String(coords.lng), address: { country_code: '', state: '' } }
    : null;

  try {
    return evalWithNominatim(openingHoursRaw, nominatim, now);
  } catch {
    if (nominatim !== null) {
      try {
        return evalWithNominatim(openingHoursRaw, null, now);
      } catch {
        return { status: 'unconfirmed' };
      }
    }
    return { status: 'unconfirmed' };
  }
}
