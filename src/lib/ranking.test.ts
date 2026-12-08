import { describe, expect, it } from 'vitest';
import { rankCinemaTargets, rankDrinkTargets } from './ranking';
import type { Venue } from './types';

const user = { lat: 40.7484, lng: -73.9857 };

describe('ranking', () => {
  it('excludes closed venues and ranks verified_open ahead of closer unconfirmed venues', () => {
    const now = new Date('2026-12-08T21:00:00');
    const venues: Venue[] = [
      { osmId: 'n1', name: 'Closed Bar', mode: 'bar', coords: { lat: 40.7485, lng: -73.9857 }, openingHoursRaw: 'Mo-Su 10:00-18:00' },
      { osmId: 'n2', name: 'Closer Unconfirmed', mode: 'bar', coords: { lat: 40.7490, lng: -73.9857 } },
      { osmId: 'n3', name: 'Verified Open', mode: 'bar', coords: { lat: 40.7520, lng: -73.9857 }, openingHoursRaw: 'Mo-Su 18:00-23:59' },
      { osmId: 'n4', name: 'Closer Verified Open', mode: 'bar', coords: { lat: 40.7500, lng: -73.9857 }, openingHoursRaw: 'Mo-Su 18:00-23:59' },
    ];
    const ranked = rankDrinkTargets(venues, user, now);
    expect(ranked.map((r) => r.venue.name)).toEqual(['Closer Verified Open', 'Verified Open', 'Closer Unconfirmed']);
    expect(ranked[0].openStatus).toBe('verified_open');
    expect(ranked[0].closesAt).toBeInstanceOf(Date);
    expect(ranked[2].openStatus).toBe('unconfirmed');
  });

  it('skips cinema shows starting sooner than travel buffer and ranks reachable cinemas by distance', () => {
    const now = new Date('2026-12-08T19:00:00');
    // ~2 km north -> ~29 min walk -> buffer 29 min -> earliest catchable is 19:29
    const farCinema: Venue = { osmId: 'c1', name: 'North Arthouse', mode: 'cinema', coords: { lat: 40.7664, lng: -73.9857 } };
    const nearCinema: Venue = { osmId: 'c3', name: 'Midtown Screen', mode: 'cinema', coords: { lat: 40.7510, lng: -73.9857 } };
    const doneCinema: Venue = { osmId: 'c2', name: 'Closed Screen', mode: 'cinema', coords: { lat: 40.7490, lng: -73.9857 } };
    const ranked = rankCinemaTargets(
      [doneCinema, farCinema, nearCinema],
      {
        c1: {
          source: 'simulated',
          screenings: [
            { title: 'Too Soon', format: '35mm', startTime: new Date('2026-12-08T19:08:00'), runtimeMinutes: 100 },
            { title: 'Late Feature', format: 'DCP', startTime: new Date('2026-12-08T21:00:00'), runtimeMinutes: 110 },
            { title: 'Catchable Feature', format: 'DCP', startTime: new Date('2026-12-08T19:45:00'), runtimeMinutes: 110 },
          ],
        },
        c2: {
          source: 'simulated',
          screenings: [{ title: 'Already Started', format: 'Standard', startTime: new Date('2026-12-08T18:50:00'), runtimeMinutes: 95 }],
        },
        c3: {
          source: 'live',
          screenings: [{ title: 'Live Matinee', format: 'IMAX', startTime: new Date('2026-12-08T19:15:00'), runtimeMinutes: 120 }],
        },
      },
      user,
      now,
    );
    expect(ranked).toHaveLength(2);
    expect(ranked[0].venue.name).toBe('Midtown Screen');
    expect(ranked[0].showtimeSource).toBe('live');
    expect(ranked[1].venue.name).toBe('North Arthouse');
    expect(ranked[1].nextScreening?.title).toBe('Catchable Feature');
    expect(ranked[1].travelBufferMinutes).toBeGreaterThanOrEqual(10);
  });

  it('excludes screenings starting more than 6 hours from now', () => {
    const now = new Date('2026-12-08T02:00:00');
    const cinema: Venue = { osmId: 'c10', name: 'Matinee House', mode: 'cinema', coords: { lat: 40.75, lng: -73.9857 } };
    const ranked = rankCinemaTargets(
      [cinema],
      {
        c10: {
          source: 'simulated',
          screenings: [
            { title: 'Too Far Ahead', format: 'DCP', startTime: new Date('2026-12-08T11:30:00'), runtimeMinutes: 100 },
            { title: 'Just Past Window', format: 'DCP', startTime: new Date('2026-12-08T08:01:00'), runtimeMinutes: 100 },
          ],
        },
      },
      user,
      now,
    );
    expect(ranked).toHaveLength(0);
  });
});
