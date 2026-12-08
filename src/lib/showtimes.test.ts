import { describe, expect, it, vi } from 'vitest';
import { buildVerifyShowtimesUrl, fetchShowtimesForCinemas, generateSimulatedScreenings } from './showtimes';
import type { Venue } from './types';

const cinema: Venue = { osmId: 'node/42', name: 'Metro Filmhouse', mode: 'cinema', coords: { lat: 12.97, lng: 77.59 } };

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  } as unknown as Storage;
}

describe('showtimes', () => {
  it('generates deterministic screenings per osmId and local date across 11:30-23:15', () => {
    const d = new Date('2026-12-08T14:00:00');
    const a = generateSimulatedScreenings('node/42', d);
    const b = generateSimulatedScreenings('node/42', d);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(5);

    for (let i = 0; i < a.length; i += 1) {
      const s = a[i];
      expect(s.startTime.getFullYear()).toBe(d.getFullYear());
      expect(s.startTime.getMonth()).toBe(d.getMonth());
      expect(s.startTime.getDate()).toBe(d.getDate());
      const mins = s.startTime.getHours() * 60 + s.startTime.getMinutes();
      expect(mins).toBeGreaterThanOrEqual(11 * 60 + 30);
      expect(mins).toBeLessThanOrEqual(23 * 60 + 15);
      if (i > 0) {
        expect(s.startTime.getTime()).toBeGreaterThanOrEqual(a[i - 1].startTime.getTime());
      }
    }
  });

  it('uses batch proxy GET with optional bearer token and falls back cleanly on error', async () => {
    const now = new Date('2026-12-08T18:00:00');
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        cinemas: [{
          osmId: 'node/42',
          name: 'Metro Filmhouse',
          screenings: [{ title: 'Chungking Express', format: '35mm', startTimeIso: '2026-12-08T19:30:00', runtimeMinutes: 102 }],
        }],
      }),
    });

    const live = await fetchShowtimesForCinemas(
      [cinema],
      cinema.coords,
      3000,
      now,
      { url: 'https://proxy.example/shows', bearerToken: 'tok' },
      { fetchImpl: okFetch as unknown as typeof fetch, storage: createMemoryStorage() },
    );
    expect(live['node/42'].source).toBe('live');
    expect(live['node/42'].screenings[0].title).toBe('Chungking Express');
    expect(live['node/42'].screenings[0].startTime).toBeInstanceOf(Date);
    expect(okFetch).toHaveBeenCalledWith(
      expect.stringContaining('https://proxy.example/shows?'),
      expect.objectContaining({
        method: 'GET',
        headers: { Authorization: 'Bearer tok' },
      }),
    );

    const badFetch = vi.fn().mockRejectedValue(new Error('network down'));
    const fallback = await fetchShowtimesForCinemas(
      [cinema],
      cinema.coords,
      3000,
      now,
      { url: 'https://proxy.example/shows' },
      { fetchImpl: badFetch as unknown as typeof fetch, storage: createMemoryStorage() },
    );
    expect(fallback['node/42'].source).toBe('simulated');
    expect(fallback['node/42'].screenings.length).toBeGreaterThanOrEqual(5);
  });

  it('caches proxy response in sessionStorage, matches by osmId then trimmed name, and skips invalid dates', async () => {
    const now = new Date('2026-12-08T18:00:00');
    const secondCinema: Venue = { osmId: 'node/99', name: 'Rex Cinema', mode: 'cinema', coords: { lat: 12.98, lng: 77.6 } };
    const unmatchedCinema: Venue = { osmId: 'node/100', name: 'Plaza', mode: 'cinema', coords: { lat: 12.99, lng: 77.61 } };
    const storage = createMemoryStorage();
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        cinemas: [
          {
            name: '  rex cinema ',
            screenings: [
              { title: 'Broken Show', startTimeIso: 'not-a-date' },
              { title: 'In the Mood for Love', format: 'DCP', startTimeIso: '2026-12-08T20:15:00', runtimeMinutes: 98 },
            ],
          },
        ],
      }),
    });

    const first = await fetchShowtimesForCinemas(
      [cinema, secondCinema, unmatchedCinema],
      cinema.coords,
      3000,
      now,
      { url: 'https://proxy.example/shows' },
      { fetchImpl: okFetch as unknown as typeof fetch, storage },
    );
    expect(first['node/99'].source).toBe('live');
    expect(first['node/99'].screenings).toHaveLength(1);
    expect(first['node/99'].screenings[0].title).toBe('In the Mood for Love');
    expect(first['node/100'].source).toBe('simulated');
    expect(okFetch).toHaveBeenCalledTimes(1);

    const second = await fetchShowtimesForCinemas(
      [cinema, secondCinema, unmatchedCinema],
      cinema.coords,
      3000,
      now,
      { url: 'https://proxy.example/shows' },
      { fetchImpl: okFetch as unknown as typeof fetch, storage },
    );
    expect(second['node/99'].source).toBe('live');
    expect(second['node/99'].screenings[0].startTime).toBeInstanceOf(Date);
    expect(okFetch).toHaveBeenCalledTimes(1);
  });

  it('handles storage read/write errors safely', async () => {
    const now = new Date('2026-12-08T18:00:00');
    const throwingStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    } as unknown as Storage;
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        cinemas: [{
          osmId: 'node/42',
          name: 'Metro Filmhouse',
          screenings: [{ title: 'Stalker', format: '35mm', startTimeIso: '2026-12-08T20:00:00', runtimeMinutes: 162 }],
        }],
      }),
    });

    const res = await fetchShowtimesForCinemas(
      [cinema],
      cinema.coords,
      3000,
      now,
      { url: 'https://proxy.example/shows' },
      { fetchImpl: okFetch as unknown as typeof fetch, storage: throwingStorage },
    );
    expect(res['node/42'].source).toBe('live');
    expect(res['node/42'].screenings[0].title).toBe('Stalker');
  });

  it('builds external verification URL from valid http(s) website or google search fallback', () => {
    expect(buildVerifyShowtimesUrl({ ...cinema, website: 'https://metro.example' })).toBe('https://metro.example');
    expect(buildVerifyShowtimesUrl({ ...cinema, website: 'javascript:alert(1)' })).toContain('Metro%20Filmhouse%20showtimes');
    expect(buildVerifyShowtimesUrl(cinema)).toContain('Metro%20Filmhouse%20showtimes');
  });
});
