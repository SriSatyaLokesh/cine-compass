import { createRequestSignal } from './overpass';
import type { Coordinates, Screening, Venue } from './types';

export interface ShowtimeProxyConfig {
  url: string;
  bearerToken?: string;
}

interface CatalogEntry {
  title: string;
  format: Screening['format'];
  runtimeMinutes: number;
}

interface ProxyScreeningRaw {
  title: string;
  format: Screening['format'];
  startTimeIso: string;
  runtimeMinutes: number;
}

interface ProxyCinemaRaw {
  osmId?: string;
  name?: string;
  screenings: ProxyScreeningRaw[];
}

const CINEPHILE_CATALOG: readonly CatalogEntry[] = [
  { title: 'In the Mood for Love', format: '35mm', runtimeMinutes: 98 },
  { title: 'Chungking Express', format: '35mm', runtimeMinutes: 102 },
  { title: 'Mulholland Drive', format: 'DCP', runtimeMinutes: 147 },
  { title: '2001: A Space Odyssey', format: 'IMAX', runtimeMinutes: 149 },
  { title: 'La Chimera', format: 'DCP', runtimeMinutes: 130 },
  { title: 'Parasite', format: 'DCP', runtimeMinutes: 132 },
  { title: 'Blade Runner: The Final Cut', format: 'IMAX', runtimeMinutes: 117 },
  { title: 'Stalker', format: '35mm', runtimeMinutes: 162 },
  { title: 'Portrait of a Lady on Fire', format: 'DCP', runtimeMinutes: 122 },
  { title: 'Drive My Car', format: 'DCP', runtimeMinutes: 179 },
  { title: 'Paris, Texas', format: '35mm', runtimeMinutes: 145 },
  { title: 'Aftersun', format: 'Standard', runtimeMinutes: 102 },
  { title: 'The Worst Person in the World', format: 'DCP', runtimeMinutes: 128 },
  { title: 'Ran', format: '35mm', runtimeMinutes: 162 },
  { title: 'Past Lives', format: 'Standard', runtimeMinutes: 106 },
  { title: 'Perfect Days', format: 'DCP', runtimeMinutes: 124 },
  { title: 'Anatomy of a Fall', format: 'Standard', runtimeMinutes: 151 },
  { title: 'Heat', format: '35mm', runtimeMinutes: 170 },
];

const SCREENING_COUNT = 6;
const VALID_FORMATS = new Set<Screening['format']>(['35mm', 'DCP', 'IMAX', 'Standard']);

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function nextSeed(seed: number): number {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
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

function normalizeProxyCinemas(raw: unknown): ProxyCinemaRaw[] {
  if (!raw || typeof raw !== 'object') return [];
  const cinemas = (raw as { cinemas?: unknown }).cinemas;
  if (!Array.isArray(cinemas)) return [];

  const normalized: ProxyCinemaRaw[] = [];
  for (const item of cinemas) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (!Array.isArray(rec.screenings)) continue;

    const screenings: ProxyScreeningRaw[] = [];
    for (const s of rec.screenings) {
      if (!s || typeof s !== 'object') continue;
      const sr = s as Record<string, unknown>;
      const title = typeof sr.title === 'string' ? sr.title.trim() : '';
      const startTimeIso = typeof sr.startTimeIso === 'string' ? sr.startTimeIso.trim() : '';
      if (!title || !startTimeIso) continue;
      const parsed = new Date(startTimeIso);
      if (Number.isNaN(parsed.getTime())) continue;

      const format =
        typeof sr.format === 'string' && VALID_FORMATS.has(sr.format as Screening['format'])
          ? (sr.format as Screening['format'])
          : 'Standard';
      const runtimeMinutes =
        typeof sr.runtimeMinutes === 'number' &&
        Number.isFinite(sr.runtimeMinutes) &&
        sr.runtimeMinutes > 0
          ? Math.round(sr.runtimeMinutes)
          : 110;

      screenings.push({ title, format, startTimeIso, runtimeMinutes });
    }

    screenings.sort(
      (a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime(),
    );

    normalized.push({
      osmId: typeof rec.osmId === 'string' && rec.osmId.trim() ? rec.osmId.trim() : undefined,
      name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : undefined,
      screenings,
    });
  }
  return normalized;
}

function toLiveScreenings(raw: ProxyScreeningRaw[]): Screening[] {
  return raw
    .map((s) => ({
      title: s.title,
      format: s.format,
      startTime: new Date(s.startTimeIso),
      runtimeMinutes: s.runtimeMinutes,
    }))
    .filter((s) => !Number.isNaN(s.startTime.getTime()))
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
}

/** Generates a deterministic daily schedule of 6 screenings between 11:30 and 23:15 local time. */
export function generateSimulatedScreenings(osmId: string, date: Date): Screening[] {
  const dateKey = toLocalDateKey(date);
  let seed = fnv1a(`${osmId}:${dateKey}`);
  const pool = [...CINEPHILE_CATALOG];
  const screenings: Screening[] = [];
  const y = date.getFullYear();
  const m = date.getMonth();
  const d = date.getDate();

  for (let i = 0; i < SCREENING_COUNT; i += 1) {
    seed = nextSeed(seed);
    const pickIdx = i + (seed % (pool.length - i));
    [pool[i], pool[pickIdx]] = [pool[pickIdx], pool[i]];
    const film = pool[i];

    seed = nextSeed(seed);
    // 6 non-overlapping 2-hour slots starting at 11:30 (690m); max = 1290 + 21*5 = 1395m (23:15).
    const mins = 690 + i * 120 + (seed % 22) * 5;
    screenings.push({
      title: film.title,
      format: film.format,
      startTime: new Date(y, m, d, Math.floor(mins / 60), mins % 60, 0, 0),
      runtimeMinutes: film.runtimeMinutes,
    });
  }

  return screenings;
}

/** Fetches live showtimes from an optional batch proxy with session caching and simulated fallback. */
export async function fetchShowtimesForCinemas(
  cinemas: Venue[],
  coords: Coordinates,
  radiusMeters: number,
  now: Date,
  proxyConfig?: ShowtimeProxyConfig,
  options?: { fetchImpl?: typeof fetch; storage?: Storage; signal?: AbortSignal },
): Promise<Record<string, { screenings: Screening[]; source: 'live' | 'simulated' }>> {
  const result: Record<string, { screenings: Screening[]; source: 'live' | 'simulated' }> = {};
  if (options?.signal?.aborted) {
    throw options.signal.reason instanceof Error
      ? options.signal.reason
      : new DOMException('The operation was aborted.', 'AbortError');
  }
  if (cinemas.length === 0) return result;

  const proxyUrl = proxyConfig?.url?.trim();
  const dateKey = toLocalDateKey(now);
  let proxyCinemas: ProxyCinemaRaw[] | null = null;

  if (proxyUrl) {
    const storage =
      options?.storage ?? (typeof sessionStorage !== 'undefined' ? sessionStorage : undefined);
    const cacheKey = `cine-compass:showtimes:v1:${proxyUrl}:${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}:${radiusMeters}:${dateKey}`;
    const cached = readJson<{ cinemas: ProxyCinemaRaw[] }>(storage, cacheKey);

    if (cached && Array.isArray(cached.cinemas)) {
      proxyCinemas = cached.cinemas;
    } else {
      try {
        const requestUrl = new URL(proxyUrl);
        requestUrl.searchParams.set('lat', String(coords.lat));
        requestUrl.searchParams.set('lng', String(coords.lng));
        requestUrl.searchParams.set('radius', String(radiusMeters));
        requestUrl.searchParams.set('date', dateKey);

        const fetchImpl = options?.fetchImpl ?? fetch;
        const headers: Record<string, string> = {};
        if (proxyConfig?.bearerToken?.trim()) {
          headers.Authorization = `Bearer ${proxyConfig.bearerToken.trim()}`;
        }

        const response = await fetchImpl(requestUrl.toString(), {
          method: 'GET',
          headers,
          signal: createRequestSignal(10000, options?.signal),
        });

        if (response.ok) {
          const payload = (await response.json()) as unknown;
          if (payload && typeof payload === 'object' && Array.isArray((payload as { cinemas?: unknown }).cinemas)) {
            proxyCinemas = normalizeProxyCinemas(payload);
            writeJson(storage, cacheKey, { cinemas: proxyCinemas });
          }
        }
      } catch (err) {
        if (options?.signal?.aborted) {
          throw err;
        }
        // Fall back to deterministic simulated schedules on proxy error.
      }
    }
  }

  const byOsmId = new Map<string, ProxyCinemaRaw>();
  const byName = new Map<string, ProxyCinemaRaw>();
  for (const pc of proxyCinemas ?? []) {
    if (pc.osmId && !byOsmId.has(pc.osmId)) byOsmId.set(pc.osmId, pc);
    if (pc.name) {
      const normName = pc.name.trim().toLowerCase();
      if (normName && !byName.has(normName)) byName.set(normName, pc);
    }
  }

  for (const venue of cinemas) {
    const matched = byOsmId.get(venue.osmId) ?? byName.get(venue.name.trim().toLowerCase());
    if (matched) {
      result[venue.osmId] = { screenings: toLiveScreenings(matched.screenings), source: 'live' };
    } else {
      result[venue.osmId] = {
        screenings: generateSimulatedScreenings(venue.osmId, now),
        source: 'simulated',
      };
    }
  }

  return result;
}

/** Builds an external verification link from a safe http(s) website or Google search fallback. */
export function buildVerifyShowtimesUrl(venue: Venue): string {
  const website = venue.website?.trim();
  if (website && /^https?:\/\//i.test(website)) {
    return website;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(`${venue.name} showtimes`)}`;
}
