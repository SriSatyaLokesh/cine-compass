import { haversineDistanceMeters } from './geo';
import type { Coordinates, Venue, VenueMode } from './types';

export const RADIUS_STEPS_METERS = [3000, 8000, 15000] as const;

const DEFAULT_ENDPOINTS = ['https://overpass-api.de/api/interpreter'];
const DEFAULT_PHOTON_ENDPOINT = 'https://photon.komoot.io/reverse';

const MODE_FILTERS: Record<VenueMode, string> = {
  cinema: '["amenity"="cinema"]',
  bar: '["amenity"~"^(bar|pub)$"]',
  liquor: '["shop"="alcohol"]',
};

const PHOTON_MODE_TAGS: Record<VenueMode, readonly string[]> = {
  cinema: ['amenity:cinema'],
  bar: ['amenity:bar', 'amenity:pub'],
  liquor: ['shop:alcohol'],
};

export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_type?: string;
    osm_id?: number;
    name?: string;
    housenumber?: string;
    street?: string;
    district?: string;
    city?: string;
  };
}

/** Builds an Overpass QL query returning nodes, ways, and relations with center tags. */
export function buildOverpassQuery(
  mode: VenueMode,
  coords: Coordinates,
  radiusMeters: number,
): string {
  const filter = MODE_FILTERS[mode];
  return [
    '[out:json][timeout:8];',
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

const PHOTON_OSM_TYPE_MAP: Record<string, 'node' | 'way' | 'relation'> = {
  N: 'node',
  W: 'way',
  R: 'relation',
};

/** Normalizes Photon reverse GeoJSON features into deduplicated Venue records within radius. */
export function normalizePhotonFeatures(
  features: PhotonFeature[],
  mode: VenueMode,
  coords: Coordinates,
  radiusMeters: number,
): Venue[] {
  const seen = new Set<string>();
  const venues: Venue[] = [];

  for (const feature of features) {
    const rawCoords = feature.geometry?.coordinates;
    const props = feature.properties;
    const name = props?.name?.trim();
    if (!rawCoords || rawCoords.length < 2 || !props?.osm_id || !name) continue;

    const [lng, lat] = rawCoords;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (haversineDistanceMeters(coords, { lat, lng }) > radiusMeters) continue;

    const osmType = PHOTON_OSM_TYPE_MAP[props.osm_type ?? 'N'] ?? 'node';
    const osmId = `${osmType}/${props.osm_id}`;
    if (seen.has(osmId)) continue;
    seen.add(osmId);

    const street = [props.housenumber, props.street].filter(Boolean).join(' ').trim();
    const address = street || props.district?.trim() || props.city?.trim() || undefined;

    venues.push({
      osmId,
      name,
      mode,
      coords: { lat, lng },
      address,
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

/** Returns true when an error represents a request cancellation. */
export function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  );
}

/** Combines a timeout AbortSignal with an optional caller AbortSignal. */
export function createRequestSignal(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeoutSignal;
  return typeof AbortSignal.any === 'function'
    ? AbortSignal.any([timeoutSignal, signal])
    : signal;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  throw signal.reason instanceof Error
    ? signal.reason
    : new DOMException('The operation was aborted.', 'AbortError');
}

async function parseJsonPayload<T>(response: Response): Promise<T> {
  if (typeof response.text === 'function') {
    const raw = await response.text();
    return JSON.parse(raw) as T;
  }
  return (await response.json()) as T;
}

async function queryOverpass(
  query: string,
  endpoints: string[],
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<OverpassElement[]> {
  const body = new URLSearchParams({ data: query }).toString();

  for (const endpoint of endpoints) {
    throwIfAborted(signal);
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body,
        signal: createRequestSignal(6000, signal),
      });
      if (!response.ok) {
        continue;
      }
      const data = await parseJsonPayload<{
        elements?: unknown;
        error?: unknown;
        remark?: unknown;
      }>(response);
      if (
        !data ||
        typeof data !== 'object' ||
        !Array.isArray(data.elements) ||
        Boolean(data.error) ||
        (Boolean(data.remark) && data.elements.length === 0)
      ) {
        continue;
      }
      return data.elements as OverpassElement[];
    } catch (err) {
      if (signal?.aborted) {
        throw err;
      }
    }
  }

  throw new Error('Nearby map service is busy or unavailable right now. Please try again shortly.');
}

async function queryPhotonFallback(
  mode: VenueMode,
  coords: Coordinates,
  radiusMeters: number,
  photonEndpoint: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<Venue[]> {
  const radiusKm = Math.max(1, Math.ceil(radiusMeters / 1000));
  const tags = PHOTON_MODE_TAGS[mode];
  const results = await Promise.allSettled(
    tags.map(async (tag) => {
      throwIfAborted(signal);
      const url = `${photonEndpoint}?lat=${coords.lat}&lon=${coords.lng}&radius=${radiusKm}&limit=30&osm_tag=${encodeURIComponent(tag)}`;
      const response = await fetchImpl(url, {
        signal: createRequestSignal(8000, signal),
      });
      if (!response.ok) {
        throw new Error(`Photon HTTP ${response.status}`);
      }
      const data = await parseJsonPayload<{ features?: PhotonFeature[] }>(response);
      if (!data || !Array.isArray(data.features)) {
        throw new Error('Invalid Photon payload');
      }
      return data.features;
    }),
  );

  throwIfAborted(signal);

  const features: PhotonFeature[] = [];
  let succeeded = 0;
  for (const res of results) {
    if (res.status === 'fulfilled') {
      succeeded += 1;
      features.push(...res.value);
    }
  }

  if (succeeded === 0) {
    throw new Error('Nearby map service is busy or unavailable right now. Please try again shortly.');
  }

  return normalizePhotonFeatures(features, mode, coords, radiusMeters);
}

/** Fetches nearby OSM venues with Overpass primary, Photon reverse fallback, and session caching. */
export async function fetchNearbyVenues(
  mode: VenueMode,
  coords: Coordinates,
  options?: {
    startRadiusMeters?: number;
    fetchImpl?: typeof fetch;
    storage?: Storage;
    endpoints?: string[];
    photonEndpoint?: string | null;
    signal?: AbortSignal;
    isAcceptable?: (venues: Venue[], radiusMeters: number) => Promise<boolean> | boolean;
  },
): Promise<{ venues: Venue[]; radiusMeters: number; fromCache: boolean }> {
  throwIfAborted(options?.signal);
  const startRadiusMeters = options?.startRadiusMeters ?? RADIUS_STEPS_METERS[0];
  const fetchImpl = options?.fetchImpl ?? fetch;
  const storage =
    options?.storage ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : undefined);
  const endpoints = options?.endpoints ?? DEFAULT_ENDPOINTS;
  const photonEndpoint =
    options?.photonEndpoint === undefined
      ? options?.endpoints
        ? null
        : DEFAULT_PHOTON_ENDPOINT
      : options.photonEndpoint;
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
  let overpassUnavailable = false;

  for (const radiusMeters of radii) {
    throwIfAborted(options?.signal);
    const radiusKey = `cine-compass:overpass:v1:${mode}:${coordKey}:${radiusMeters}`;
    const cachedVenues = readJson<Venue[]>(storage, radiusKey);
    const fromCache = cachedVenues !== null;

    let venues: Venue[];
    if (cachedVenues !== null) {
      venues = cachedVenues;
    } else if (!overpassUnavailable) {
      try {
        venues = normalizeOverpassElements(
          await queryOverpass(
            buildOverpassQuery(mode, coords, radiusMeters),
            endpoints,
            fetchImpl,
            options?.signal,
          ),
          mode,
        );
      } catch (err) {
        if (options?.signal?.aborted || !photonEndpoint) {
          throw err;
        }
        overpassUnavailable = true;
        venues = await queryPhotonFallback(
          mode,
          coords,
          radiusMeters,
          photonEndpoint,
          fetchImpl,
          options?.signal,
        );
      }
    } else {
      venues = await queryPhotonFallback(
        mode,
        coords,
        radiusMeters,
        photonEndpoint!,
        fetchImpl,
        options?.signal,
      );
    }

    throwIfAborted(options?.signal);

    if (!fromCache) {
      writeJson(storage, radiusKey, venues);
    }

    lastVenues = venues;
    lastFromCache = fromCache;

    if (await accept(venues, radiusMeters)) {
      throwIfAborted(options?.signal);
      if (!isAcceptable) {
        writeJson(storage, resolvedKey, { venues, radiusMeters });
      }
      return { venues, radiusMeters, fromCache };
    }
  }

  throwIfAborted(options?.signal);
  const lastRadius = radii[radii.length - 1];
  if (!isAcceptable) {
    writeJson(storage, resolvedKey, { venues: lastVenues, radiusMeters: lastRadius });
  }
  return { venues: lastVenues, radiusMeters: lastRadius, fromCache: lastFromCache };
}
