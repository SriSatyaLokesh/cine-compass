import type { Coordinates, Venue, VenueMode } from './types';

export const RADIUS_STEPS_METERS = [3000, 8000, 15000] as const;

const DEFAULT_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const MODE_FILTERS: Record<VenueMode, string> = {
  cinema: '["amenity"="cinema"]',
  bar: '["amenity"~"^(bar|pub)$"]',
  liquor: '["shop"="alcohol"]',
};

export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** Builds an Overpass QL query returning nodes, ways, and relations with center tags. */
export function buildOverpassQuery(
  mode: VenueMode,
  coords: Coordinates,
  radiusMeters: number,
): string {
  const filter = MODE_FILTERS[mode];
  return [
    '[out:json][timeout:12];',
    '(',
    `  nwr${filter}(around:${radiusMeters},${coords.lat},${coords.lng});`,
    ');',
    'out center tags;',
  ].join('\n');
}

/** Normalizes Overpass elements into deduplicated named Venue records. */
export function normalizeOverpassElements(
  elements: OverpassElement[],
  mode: VenueMode,
): Venue[] {
  const seen = new Set<string>();
  const venues: Venue[] = [];

  for (const el of elements) {
    const osmId = `${el.type}/${el.id}`;
    if (seen.has(osmId)) continue;

    const tags = el.tags ?? {};
    const name = tags.name?.trim();
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (!name || lat == null || lng == null) continue;

    seen.add(osmId);
    const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ').trim();
    const address = street || tags['addr:full']?.trim() || undefined;
    const website = tags.website?.trim() || tags['contact:website']?.trim() || undefined;
    const openingHoursRaw = tags.opening_hours?.trim() || undefined;

    venues.push({
      osmId,
      name,
      mode,
      coords: { lat, lng },
      address,
      website,
      openingHoursRaw,
    });
  }

  return venues;
}

function readJson<T>(storage: Storage | undefined, key: string): T | null {
  try {
    const raw = storage?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(storage: Storage | undefined, key: string, value: unknown): void {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private mode failures.
  }
}

async function queryOverpass(
  query: string,
  endpoints: string[],
  fetchImpl: typeof fetch,
): Promise<OverpassElement[]> {
  let lastError: unknown;
  const body = new URLSearchParams({ data: query }).toString();

  for (const endpoint of endpoints) {
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body,
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) {
        lastError = new Error(`Overpass HTTP ${response.status}`);
        continue;
      }
      const data = (await response.json()) as { elements?: OverpassElement[] };
      return data.elements ?? [];
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('All Overpass endpoints failed');
}

/** Fetches nearby OSM venues with expanding search radius and session caching. */
export async function fetchNearbyVenues(
  mode: VenueMode,
  coords: Coordinates,
  options?: {
    startRadiusMeters?: number;
    fetchImpl?: typeof fetch;
    storage?: Storage;
    endpoints?: string[];
    isAcceptable?: (venues: Venue[], radiusMeters: number) => Promise<boolean> | boolean;
  },
): Promise<{ venues: Venue[]; radiusMeters: number; fromCache: boolean }> {
  const startRadiusMeters = options?.startRadiusMeters ?? RADIUS_STEPS_METERS[0];
  const fetchImpl = options?.fetchImpl ?? fetch;
  const storage =
    options?.storage ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : undefined);
  const endpoints = options?.endpoints ?? DEFAULT_ENDPOINTS;
  const isAcceptable = options?.isAcceptable;
  const accept = isAcceptable ?? ((v: Venue[]) => v.length > 0);

  const coordKey = `${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}`;
  const resolvedKey = `cine-compass:overpass-resolved:v1:${mode}:${coordKey}:${startRadiusMeters}`;

  if (!isAcceptable) {
    const cachedResolved = readJson<{ venues: Venue[]; radiusMeters: number }>(storage, resolvedKey);
    if (cachedResolved) {
      return { ...cachedResolved, fromCache: true };
    }
  }

  const radii = [
    startRadiusMeters,
    ...RADIUS_STEPS_METERS.filter((r) => r > startRadiusMeters),
  ];

  let lastVenues: Venue[] = [];
  let lastFromCache = false;

  for (const radiusMeters of radii) {
    const radiusKey = `cine-compass:overpass:v1:${mode}:${coordKey}:${radiusMeters}`;
    const cachedVenues = readJson<Venue[]>(storage, radiusKey);
    const fromCache = cachedVenues !== null;
    const venues =
      cachedVenues ??
      normalizeOverpassElements(
        await queryOverpass(buildOverpassQuery(mode, coords, radiusMeters), endpoints, fetchImpl),
        mode,
      );

    if (!fromCache) {
      writeJson(storage, radiusKey, venues);
    }

    lastVenues = venues;
    lastFromCache = fromCache;

    if (await accept(venues, radiusMeters)) {
      if (!isAcceptable) {
        writeJson(storage, resolvedKey, { venues, radiusMeters });
      }
      return { venues, radiusMeters, fromCache };
    }
  }

  const lastRadius = radii[radii.length - 1];
  if (!isAcceptable) {
    writeJson(storage, resolvedKey, { venues: lastVenues, radiusMeters: lastRadius });
  }
  return { venues: lastVenues, radiusMeters: lastRadius, fromCache: lastFromCache };
}
