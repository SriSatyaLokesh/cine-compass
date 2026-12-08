import { describe, expect, it, vi } from 'vitest';
import { buildOverpassQuery, fetchNearbyVenues, normalizeOverpassElements } from './overpass';

const coords = { lat: 12.9716, lng: 77.5946 };

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  } as unknown as Storage;
}

describe('overpass discovery', () => {
  it('builds queries for cinema, bar|pub, and shop=alcohol with out center tags', () => {
    expect(buildOverpassQuery('cinema', coords, 3000)).toContain('"amenity"="cinema"');
    expect(buildOverpassQuery('bar', coords, 3000)).toContain('"amenity"~"^(bar|pub)$"');
    expect(buildOverpassQuery('liquor', coords, 3000)).toContain('"shop"="alcohol"');
    expect(buildOverpassQuery('cinema', coords, 3000)).toContain('out center tags;');
  });

  it('normalizes nodes and way centers, dedupes ids, and drops unnamed elements', () => {
    const venues = normalizeOverpassElements(
      [
        {
          type: 'node',
          id: 1,
          lat: 12.97,
          lon: 77.59,
          tags: { name: 'Rex Cinema', website: 'https://rex.example', opening_hours: '10:00-23:00' },
        },
        { type: 'node', id: 1, lat: 12.97, lon: 77.59, tags: { name: 'Rex Cinema' } },
        {
          type: 'way',
          id: 2,
          center: { lat: 12.98, lon: 77.6 },
          tags: { name: 'Plaza', 'addr:housenumber': '42', 'addr:street': 'MG Road' },
        },
        { type: 'node', id: 3, lat: 12.99, lon: 77.61, tags: {} },
      ],
      'cinema',
    );
    expect(venues).toHaveLength(2);
    expect(venues[0].osmId).toBe('node/1');
    expect(venues[0].website).toBe('https://rex.example');
    expect(venues[0].openingHoursRaw).toBe('10:00-23:00');
    expect(venues[1].coords).toEqual({ lat: 12.98, lng: 77.6 });
    expect(venues[1].address).toBe('42 MG Road');
  });

  it('expands radius when 0 venues found, stops when any venue is found, and uses session cache', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ elements: [] }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          elements: [
            { type: 'node', id: 9, lat: 12.97, lon: 77.59, tags: { name: 'No Hours Bar' } },
          ],
        }),
      });
    const storage = createMemoryStorage();

    const first = await fetchNearbyVenues('bar', coords, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      storage,
    });
    expect(first.radiusMeters).toBe(8000);
    expect(first.venues).toHaveLength(1);
    expect(first.fromCache).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    const second = await fetchNearbyVenues('bar', coords, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      storage,
    });
    expect(second.fromCache).toBe(true);
    expect(second.radiusMeters).toBe(8000);
    expect(second.venues).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('falls back to the next mirror on HTTP error or network failure', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 504 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          elements: [
            { type: 'node', id: 12, lat: 12.97, lon: 77.59, tags: { name: 'Mirror Wine' } },
          ],
        }),
      });

    const res = await fetchNearbyVenues('liquor', coords, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      storage: createMemoryStorage(),
      endpoints: ['https://primary.example/api', 'https://mirror.example/api'],
    });
    expect(res.venues.map((v) => v.name)).toEqual(['Mirror Wine']);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('expands radius via isAcceptable, skips resolvedKey shortcut, and reuses per-radius cache', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          elements: [
            { type: 'node', id: 21, lat: 12.97, lon: 77.59, tags: { name: 'Closed Pub', opening_hours: '09:00-14:00' } },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          elements: [
            { type: 'node', id: 22, lat: 12.99, lon: 77.61, tags: { name: 'Late Pub', opening_hours: '24/7' } },
          ],
        }),
      });
    const storage = createMemoryStorage();

    const first = await fetchNearbyVenues('bar', coords, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      storage,
      isAcceptable: (venues) => venues.some((v) => v.name === 'Late Pub'),
    });
    expect(first.radiusMeters).toBe(8000);
    expect(first.venues.map((v) => v.name)).toEqual(['Late Pub']);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    // Next call with a stricter/different predicate re-evaluates using per-radius cache (0 extra fetches)
    const second = await fetchNearbyVenues('bar', coords, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      storage,
      isAcceptable: (venues) => venues.some((v) => v.name === 'Closed Pub'),
    });
    expect(second.radiusMeters).toBe(3000);
    expect(second.fromCache).toBe(true);
    expect(second.venues.map((v) => v.name)).toEqual(['Closed Pub']);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('returns last-radius venues when isAcceptable rejects every radius', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        elements: [
          { type: 'node', id: 31, lat: 12.97, lon: 77.59, tags: { name: 'Only Closed Bar' } },
        ],
      }),
    });

    const res = await fetchNearbyVenues('bar', coords, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      storage: createMemoryStorage(),
      isAcceptable: () => false,
    });
    expect(res.radiusMeters).toBe(15000);
    expect(res.venues.map((v) => v.name)).toEqual(['Only Closed Bar']);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });
});
