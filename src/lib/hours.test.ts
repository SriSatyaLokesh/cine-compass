import { describe, expect, it } from 'vitest';
import { evaluateOpeningHours } from './hours';

const coords = { lat: 40.7484, lng: -73.9857 };

describe('evaluateOpeningHours', () => {
  it('returns unconfirmed when tag is missing, empty, unknown, or malformed', () => {
    expect(evaluateOpeningHours(undefined, coords, new Date('2026-12-08T21:00:00'))).toEqual({
      status: 'unconfirmed',
    });
    expect(evaluateOpeningHours('   ', coords, new Date('2026-12-08T21:00:00'))).toEqual({
      status: 'unconfirmed',
    });
    expect(
      evaluateOpeningHours('by appointment only ???', coords, new Date('2026-12-08T21:00:00')),
    ).toEqual({ status: 'unconfirmed' });
    expect(evaluateOpeningHours('Mo-Su unknown', coords, new Date('2026-12-08T21:00:00'))).toEqual({
      status: 'unconfirmed',
    });
  });

  it('handles open, closed, 24/7, and overnight hours past midnight', () => {
    const tOpen = new Date('2026-12-08T21:30:00'); // Tuesday
    const resOpen = evaluateOpeningHours('Mo-Su 18:00-23:00', coords, tOpen);
    expect(resOpen.status).toBe('verified_open');
    expect(resOpen.closesAt?.getHours()).toBe(23);

    const tClosed = new Date('2026-12-08T10:00:00');
    expect(evaluateOpeningHours('Mo-Su 18:00-23:00', coords, tClosed).status).toBe('closed');

    const res247 = evaluateOpeningHours('24/7', coords, tClosed);
    expect(res247.status).toBe('verified_open');
    expect(res247.closesAt).toBeUndefined();

    const tAfterMidnight = new Date('2026-12-09T01:15:00'); // Wednesday 01:15
    const resOvernight = evaluateOpeningHours('Tu-Sa 18:00-02:00', coords, tAfterMidnight);
    expect(resOvernight.status).toBe('verified_open');
    expect(resOvernight.closesAt?.getHours()).toBe(2);
  });
});
