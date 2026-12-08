# Cine Compass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a complete, zero-key, mobile-first web app deployable on GitHub Pages that locates nearby cinema theatres, bars, or liquor stores via OpenStreetMap and guides the user to the nearest qualifying spot using a live compass UI.

**Architecture:** Client-side Vite + React + TypeScript application querying OpenStreetMap's Overpass API directly from the browser with `sessionStorage` caching and radius expansion (`3 km -> 8 km -> 15 km`), parsing OSM `opening_hours` in-browser for bars/liquor stores, and pairing real nearby cinemas with a deterministic cinephile showtime schedule (plus an optional `localStorage`-configured batch proxy hook). Browser Geolocation and `DeviceOrientationEvent` drive a smooth relative compass needle on mobile HTTPS with a North-up bearing dial and manual-location fallback on desktop.

**Tech Stack:** Vite, React, TypeScript, `opening_hours` (npm), Vitest, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, GitHub Actions (GitHub Pages deploy).

**Spec:** `docs/superpowers/specs/2026-12-08-cine-compass-design.md`

## Global Constraints

- Static GitHub Pages hosting only: zero backend servers and zero bundled secret API keys.
- Three user-selectable modes: `cinema` (Cinema Theatre), `bar` (Bar), and `liquor` (Liquor Store).
- Cinema reachability buffer: `max(10, ceil(distanceMeters / 70))` minutes; never select a show starting sooner than `now + travelBufferMinutes`.
- Open-hours ranking for bars & liquor stores: Tier 1 (`verified_open`) ranks ahead of Tier 2 (`unconfirmed`); `closed` venues are excluded.
- Radius expansion `[3000, 8000, 15000]` meters stops as soon as at least one Tier 1 or Tier 2 candidate is found; if selected venue is `unconfirmed`, expose a manual **Search wider** action.
- Optional live showtimes proxy (`localStorage`): single batch `GET <proxyUrl>?lat=<lat>&lng=<lng>&radius=<meters>&date=<YYYY-MM-DD>` (optional `Authorization: Bearer <token>`), expecting `{ cinemas: [{ osmId?: string, name: string, screenings: [{ title: string, format?: string, startTimeIso: string, runtimeMinutes?: number }] }] }`, matching by `osmId` then normalized `name`, falling back to simulated schedules on error or miss.
- GitHub Pages deployment target: `.github/workflows/deploy.yml` triggers on push to `main` (and `workflow_dispatch`), setting Vite `base` cleanly for `username.github.io/repo-name/`.

## Review Focus

- **359° ↔ 0° compass wrap-around:** Crossing North must take the shortest angular delta rather than spinning 350° backward (`stepSmoothedAngle` test in Task 2).
- **Overnight bar hours past midnight:** Evaluating `18:00-02:00` at `01:15` local time must return `verified_open` with closing time `02:00` (`evaluateOpeningHours` overnight test in Task 3).
- **Unreachable "next show" trap:** A screening starting in 8 minutes at a theatre 2 km away (`29 min` walk) must be skipped for a later catchable screening (`rankCinemaTargets` reachability test in Task 4).
- **Malformed OSM `opening_hours` and sparse-area radius stop:** Unparseable `opening_hours` strings must not throw (degrade to `unconfirmed`), and finding only `unconfirmed` venues within `3000 m` must stop automatic expansion (`evaluateOpeningHours` + `fetchNearbyVenues` tests in Task 3).
- **Failing or invalid optional proxy:** Network errors, HTTP 500s, or malformed JSON from the user-configured proxy URL must fall back seamlessly to deterministic simulated schedules (`fetchShowtimesForCinemas` fallback test in Task 4).

---

### Task 1: Project Scaffold, Tooling & GitHub Pages Workflow

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `index.html`
- Create: `.gitignore`
- Create: `.github/workflows/deploy.yml`
- Create: `src/main.tsx`
- Create: `src/App.tsx`
- Test: `src/App.smoke.test.tsx`

**Interfaces:**
- Produces: runnable `npm test` (`vitest run`), `npm run build` (`tsc -b && vite build` or `tsc --noEmit && vite build`), and `.github/workflows/deploy.yml` targeting `main`.

- [ ] **Step 1: Initialize `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, and `.gitignore`**

  Create `package.json` with React 19, ReactDOM 19, `opening_hours` (`^3.16.0`), TypeScript, Vite, `@vitejs/plugin-react`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@types/react`, `@types/react-dom`.
  Configure `vite.config.ts` with `base: process.env.VITE_BASE_PATH ?? './'` and `test: { environment: 'jsdom', setupFiles: './src/test-setup.ts', globals: true }`.
  Configure `index.html` with `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />`, `<meta name="theme-color" content="#090b10" />`, and `<title>Cine Compass</title>`.
  Ensure `.gitignore` ignores `node_modules/`, `dist/`, `.superpowers/`, and `coverage/`.

- [ ] **Step 2: Write the failing smoke test `src/App.smoke.test.tsx`**

```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App smoke', () => {
  it('renders Cine Compass heading', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /cine compass/i })).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Install dependencies and verify the smoke test fails before `App.tsx` exists**

  Run: `npm install && npm test`
  Expected: FAIL because `./App` does not exist yet.

- [ ] **Step 4: Create `src/test-setup.ts`, minimal `src/App.tsx`, `src/main.tsx`, and `.github/workflows/deploy.yml`**

  - `src/test-setup.ts`: imports `@testing-library/jest-dom/vitest`.
  - `src/App.tsx`: minimal shell rendering `<h1>Cine Compass</h1>`.
  - `.github/workflows/deploy.yml`: triggers on `push: branches: [main]` and `workflow_dispatch`; sets `permissions: { contents: read, pages: write, id-token: write }`; uses `actions/checkout@v4`, `actions/setup-node@v4` (Node 22, npm cache), runs `npm ci`, `npm test`, `npm run build` with `VITE_BASE_PATH: "/${{ github.event.repository.name }}/"`, uploads `dist/` via `actions/upload-pages-artifact@v3`, and deploys via `actions/deploy-pages@v4`.

- [ ] **Step 5: Verify build and smoke test pass**

  Run: `npm test && npm run build`
  Expected: `1 passed`, TypeScript typecheck clean, `dist/index.html` generated.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json tsconfig.json vite.config.ts index.html .gitignore .github/workflows/deploy.yml src/main.tsx src/App.tsx src/test-setup.ts src/App.smoke.test.tsx
git commit -m "chore: scaffold vite react typescript app and github pages workflow"
```

---

### Task 2: Domain Types, Geo Math & Compass Utilities

**Files:**
- Create: `src/lib/types.ts`
- Create: `src/lib/geo.ts`
- Test: `src/lib/geo.test.ts`

**Interfaces:**
- Produces (`src/lib/types.ts`):
  - `export type VenueMode = 'cinema' | 'bar' | 'liquor';`
  - `export type OpenStatus = 'verified_open' | 'unconfirmed' | 'closed';`
  - `export interface Coordinates { lat: number; lng: number; }`
  - `export interface Venue { osmId: string; name: string; mode: VenueMode; coords: Coordinates; address?: string; website?: string; openingHoursRaw?: string; }`
  - `export interface Screening { title: string; format: '35mm' | 'DCP' | 'IMAX' | 'Standard'; startTime: Date; runtimeMinutes: number; }`
  - `export interface RankedTarget { venue: Venue; distanceMeters: number; bearingDegrees: number; walkMinutes: number; openStatus: OpenStatus; closesAt?: Date; nextScreening?: Screening; travelBufferMinutes?: number; showtimeSource?: 'live' | 'simulated'; }`
- Produces (`src/lib/geo.ts`):
  - `haversineDistanceMeters(from: Coordinates, to: Coordinates): number`
  - `calculateBearingDegrees(from: Coordinates, to: Coordinates): number`
  - `shortestAngleDelta(currentDeg: number, targetDeg: number): number`
  - `stepSmoothedAngle(currentContinuousDeg: number, targetDeg: number): number`
  - `estimateWalkMinutes(distanceMeters: number): number`
  - `cinemaArrivalBufferMinutes(distanceMeters: number): number`
  - `formatDistance(distanceMeters: number): string`
  - `cardinalDirection(bearingDeg: number): string`
  - `buildMapsUrls(coords: Coordinates, label?: string): { googleMapsUrl: string; appleMapsUrl: string }`

- [ ] **Step 1: Write the failing tests in `src/lib/geo.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import {
  buildMapsUrls,
  calculateBearingDegrees,
  cardinalDirection,
  cinemaArrivalBufferMinutes,
  estimateWalkMinutes,
  formatDistance,
  haversineDistanceMeters,
  shortestAngleDelta,
  stepSmoothedAngle,
} from './geo';

describe('geo & compass math', () => {
  it('computes haversine distance accurately', () => {
    const d = haversineDistanceMeters({ lat: 40.7484, lng: -73.9857 }, { lat: 40.758, lng: -73.9855 });
    expect(d).toBeGreaterThan(1050);
    expect(d).toBeLessThan(1090);
  });

  it('computes cardinal forward bearings (0=N, 90=E, 180=S, 270=W)', () => {
    expect(calculateBearingDegrees({ lat: 10, lng: 20 }, { lat: 11, lng: 20 })).toBeCloseTo(0, 1);
    expect(calculateBearingDegrees({ lat: 0, lng: 20 }, { lat: 0, lng: 21 })).toBeCloseTo(90, 1);
    expect(calculateBearingDegrees({ lat: 10, lng: 20 }, { lat: 9, lng: 20 })).toBeCloseTo(180, 1);
    expect(calculateBearingDegrees({ lat: 0, lng: 20 }, { lat: 0, lng: 19 })).toBeCloseTo(270, 1);
  });

  it('wraps 359 <-> 0 via shortest delta without spinning backward', () => {
    expect(shortestAngleDelta(355, 5)).toBe(10);
    expect(shortestAngleDelta(5, 355)).toBe(-10);
    expect(stepSmoothedAngle(355, 5)).toBe(365);
    expect(stepSmoothedAngle(365, 355)).toBe(355);
  });

  it('calculates walk minutes, cinema buffer, formatted distance, cardinals, and map URLs', () => {
    expect(estimateWalkMinutes(350)).toBe(5);
    expect(cinemaArrivalBufferMinutes(350)).toBe(10);
    expect(cinemaArrivalBufferMinutes(2000)).toBe(29);
    expect(formatDistance(420)).toBe('420 m');
    expect(formatDistance(1450)).toBe('1.5 km');
    expect(cardinalDirection(135)).toBe('SE');
    const urls = buildMapsUrls({ lat: 12.97, lng: 77.59 }, 'Rex');
    expect(urls.googleMapsUrl).toContain('destination=12.97%2C77.59');
    expect(urls.appleMapsUrl).toContain('daddr=12.97%2C77.59');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

  Run: `npx vitest run src/lib/geo.test.ts`
  Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/lib/types.ts` and `src/lib/geo.ts`**

  - `haversineDistanceMeters`: Earth radius `6371000` m.
  - `calculateBearingDegrees`: standard spherical forward azimuth normalized to `[0, 360)`.
  - `shortestAngleDelta`: `((targetDeg - currentDeg + 540) % 360) - 180` (with `((currentDeg % 360) + 360) % 360` normalization).
  - `stepSmoothedAngle`: `currentContinuousDeg + shortestAngleDelta(currentContinuousDeg, targetDeg)`.
  - `estimateWalkMinutes`: `Math.max(1, Math.ceil(distanceMeters / 70))`.
  - `cinemaArrivalBufferMinutes`: `Math.max(10, Math.ceil(distanceMeters / 70))`.
  - `formatDistance`: `< 1000` -> `${Math.round(m)} m`, else `${(m / 1000).toFixed(1)} km`.
  - `cardinalDirection`: 8-point compass (`N`, `NE`, `E`, `SE`, `S`, `SW`, `W`, `NW`).
  - `buildMapsUrls`: Google Maps `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${coords.lat},${coords.lng}`)}` and Apple Maps `https://maps.apple.com/?daddr=${encodeURIComponent(`${coords.lat},${coords.lng}`)}`.

- [ ] **Step 4: Run test to verify it passes**

  Run: `npx vitest run src/lib/geo.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/types.ts src/lib/geo.ts src/lib/geo.test.ts
git commit -m "feat: add core domain types and geo compass utilities"
```

---

### Task 3: Opening Hours Evaluation & Overpass Venue Discovery

**Files:**
- Create: `src/lib/hours.ts`
- Create: `src/lib/overpass.ts`
- Test: `src/lib/hours.test.ts`
- Test: `src/lib/overpass.test.ts`

**Interfaces:**
- Consumes: `Coordinates`, `OpenStatus`, `Venue`, `VenueMode` from `src/lib/types.ts`
- Produces (`src/lib/hours.ts`):
  - `evaluateOpeningHours(openingHoursRaw: string | undefined, coords: Coordinates, now: Date): { status: OpenStatus; closesAt?: Date }`
- Produces (`src/lib/overpass.ts`):
  - `RADIUS_STEPS_METERS = [3000, 8000, 15000] as const`
  - `buildOverpassQuery(mode: VenueMode, coords: Coordinates, radiusMeters: number): string`
  - `normalizeOverpassElements(elements: OverpassElement[], mode: VenueMode): Venue[]`
  - `fetchNearbyVenues(mode: VenueMode, coords: Coordinates, options?: { startRadiusMeters?: number; fetchImpl?: typeof fetch; storage?: Storage; endpoints?: string[] }): Promise<{ venues: Venue[]; radiusMeters: number; fromCache: boolean }>`

- [ ] **Step 1: Inspect `node_modules/opening_hours/types/index.d.ts` briefly and write failing tests in `src/lib/hours.test.ts` & `src/lib/overpass.test.ts`**

  Verify the exact constructor signature and `getNextChange` return type of `opening_hours` before writing `src/lib/hours.ts`.

  `src/lib/hours.test.ts`:
  ```ts
  import { describe, expect, it } from 'vitest';
  import { evaluateOpeningHours } from './hours';

  const coords = { lat: 40.7484, lng: -73.9857 };

  describe('evaluateOpeningHours', () => {
    it('returns unconfirmed when tag is missing or malformed', () => {
      expect(evaluateOpeningHours(undefined, coords, new Date('2026-12-08T21:00:00'))).toEqual({ status: 'unconfirmed' });
      expect(evaluateOpeningHours('by appointment only ???', coords, new Date('2026-12-08T21:00:00'))).toEqual({ status: 'unconfirmed' });
    });

    it('handles open, closed, 24/7, and overnight hours past midnight', () => {
      const tOpen = new Date('2026-12-08T21:30:00'); // Tuesday
      const resOpen = evaluateOpeningHours('Mo-Su 18:00-23:00', coords, tOpen);
      expect(resOpen.status).toBe('verified_open');
      expect(resOpen.closesAt?.getHours()).toBe(23);

      const tClosed = new Date('2026-12-08T10:00:00');
      expect(evaluateOpeningHours('Mo-Su 18:00-23:00', coords, tClosed).status).toBe('closed');

      expect(evaluateOpeningHours('24/7', coords, tClosed).status).toBe('verified_open');

      const tAfterMidnight = new Date('2026-12-09T01:15:00'); // Wednesday 01:15
      const resOvernight = evaluateOpeningHours('Tu-Sa 18:00-02:00', coords, tAfterMidnight);
      expect(resOvernight.status).toBe('verified_open');
      expect(resOvernight.closesAt?.getHours()).toBe(2);
    });
  });
  ```

  `src/lib/overpass.test.ts`:
  ```ts
  import { describe, expect, it, vi } from 'vitest';
  import { buildOverpassQuery, fetchNearbyVenues, normalizeOverpassElements } from './overpass';

  const coords = { lat: 12.9716, lng: 77.5946 };

  describe('overpass discovery', () => {
    it('builds queries for cinema, bar|pub, and shop=alcohol with out center tags', () => {
      expect(buildOverpassQuery('cinema', coords, 3000)).toContain('"amenity"="cinema"');
      expect(buildOverpassQuery('bar', coords, 3000)).toContain('"amenity"~"^(bar|pub)$"');
      expect(buildOverpassQuery('liquor', coords, 3000)).toContain('"shop"="alcohol"');
      expect(buildOverpassQuery('cinema', coords, 3000)).toContain('out center tags;');
    });

    it('normalizes nodes and way centers, dedupes ids, and drops unnamed elements', () => {
      const venues = normalizeOverpassElements([
        { type: 'node', id: 1, lat: 12.97, lon: 77.59, tags: { name: 'Rex Cinema', website: 'https://rex.example' } },
        { type: 'node', id: 1, lat: 12.97, lon: 77.59, tags: { name: 'Rex Cinema' } },
        { type: 'way', id: 2, center: { lat: 12.98, lon: 77.60 }, tags: { name: 'Plaza', 'addr:street': 'MG Road' } },
        { type: 'node', id: 3, lat: 12.99, lon: 77.61, tags: {} },
      ], 'cinema');
      expect(venues).toHaveLength(2);
      expect(venues[0].osmId).toBe('node/1');
      expect(venues[1].coords).toEqual({ lat: 12.98, lng: 77.60 });
    });

    it('expands radius when 0 venues found, stops when any venue is found, and uses session cache', async () => {
      const mockFetch = vi.fn()
        .mockResolvedValueOnce({ ok: true, json: async () => ({ elements: [] }) })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({ elements: [{ type: 'node', id: 9, lat: 12.97, lon: 77.59, tags: { name: 'No Hours Bar' } }] }),
        });
      const store = new Map<string, string>();
      const storage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      } as unknown as Storage;

      const first = await fetchNearbyVenues('bar', coords, { fetchImpl: mockFetch as unknown as typeof fetch, storage });
      expect(first.radiusMeters).toBe(8000);
      expect(first.venues).toHaveLength(1);
      expect(first.fromCache).toBe(false);
      expect(mockFetch).toHaveBeenCalledTimes(2);

      const second = await fetchNearbyVenues('bar', coords, { fetchImpl: mockFetch as unknown as typeof fetch, storage });
      expect(second.fromCache).toBe(true);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });
  ```

- [ ] **Step 2: Run tests to verify they fail**

  Run: `npx vitest run src/lib/hours.test.ts src/lib/overpass.test.ts`
  Expected: FAIL with modules not found.

- [ ] **Step 3: Implement `src/lib/hours.ts` and `src/lib/overpass.ts`**

  - `src/lib/hours.ts`: wrap `new opening_hours(openingHoursRaw, { lat: coords.lat, lon: coords.lng, address: { country_code: '', state: '' } })` in `try/catch`; if `oh.getState(now)` is true, call `oh.getNextChange(now)` (`Date | undefined`) for `closesAt` and return `{ status: 'verified_open', closesAt }`; if false, return `{ status: 'closed' }`; on missing or thrown parse error, return `{ status: 'unconfirmed' }`.
  - `src/lib/overpass.ts`:
    - Default mirrors: `['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']`.
    - Cache key: `cine-compass:overpass:v1:${mode}:${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}:${radiusMeters}`.
    - Also cache the resolved radius result under `cine-compass:overpass-resolved:v1:${mode}:${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}:${startRadiusMeters}` so repeat queries return immediately from cache without re-running empty `3000 m` calls.
    - Try mirrors in sequence with `AbortSignal.timeout(12000)` on HTTP `!ok` / network error; expand radius only when `venues.length === 0`.

- [ ] **Step 4: Run tests to verify they pass**

  Run: `npx vitest run src/lib/hours.test.ts src/lib/overpass.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/hours.ts src/lib/overpass.ts src/lib/hours.test.ts src/lib/overpass.test.ts
git commit -m "feat: add osm opening hours evaluator and overpass discovery"
```

---

### Task 4: Showtimes Engine, Optional Proxy Hook & Target Ranking

**Files:**
- Create: `src/lib/showtimes.ts`
- Create: `src/lib/ranking.ts`
- Test: `src/lib/showtimes.test.ts`
- Test: `src/lib/ranking.test.ts`

**Interfaces:**
- Consumes: `Coordinates`, `RankedTarget`, `Screening`, `Venue` (`src/lib/types.ts`), `calculateBearingDegrees`, `cinemaArrivalBufferMinutes`, `estimateWalkMinutes`, `haversineDistanceMeters` (`src/lib/geo.ts`), `evaluateOpeningHours` (`src/lib/hours.ts`)
- Produces (`src/lib/showtimes.ts`):
  - `export interface ShowtimeProxyConfig { url: string; bearerToken?: string; }`
  - `generateSimulatedScreenings(osmId: string, date: Date): Screening[]`
  - `fetchShowtimesForCinemas(cinemas: Venue[], coords: Coordinates, radiusMeters: number, now: Date, proxyConfig?: ShowtimeProxyConfig, options?: { fetchImpl?: typeof fetch; storage?: Storage }): Promise<Record<string, { screenings: Screening[]; source: 'live' | 'simulated' }>>`
  - `buildVerifyShowtimesUrl(venue: Venue): string`
- Produces (`src/lib/ranking.ts`):
  - `rankDrinkTargets(venues: Venue[], coords: Coordinates, now: Date): RankedTarget[]`
  - `rankCinemaTargets(venues: Venue[], showtimesById: Record<string, { screenings: Screening[]; source: 'live' | 'simulated' }>, coords: Coordinates, now: Date): RankedTarget[]`

- [ ] **Step 1: Write failing tests in `src/lib/showtimes.test.ts` and `src/lib/ranking.test.ts`**

  `src/lib/showtimes.test.ts`:
  ```ts
  import { describe, expect, it, vi } from 'vitest';
  import { buildVerifyShowtimesUrl, fetchShowtimesForCinemas, generateSimulatedScreenings } from './showtimes';
  import type { Venue } from './types';

  const cinema: Venue = { osmId: 'node/42', name: 'Metro Filmhouse', mode: 'cinema', coords: { lat: 12.97, lng: 77.59 } };

  describe('showtimes', () => {
    it('generates deterministic screenings per osmId and date', () => {
      const d = new Date('2026-12-08T14:00:00');
      const a = generateSimulatedScreenings('node/42', d);
      const b = generateSimulatedScreenings('node/42', d);
      expect(a).toEqual(b);
      expect(a.length).toBeGreaterThanOrEqual(5);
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

      const live = await fetchShowtimesForCinemas([cinema], cinema.coords, 3000, now, { url: 'https://proxy.example/shows', bearerToken: 'tok' }, { fetchImpl: okFetch as unknown as typeof fetch });
      expect(live['node/42'].source).toBe('live');
      expect(live['node/42'].screenings[0].title).toBe('Chungking Express');

      const badFetch = vi.fn().mockRejectedValue(new Error('network down'));
      const fallback = await fetchShowtimesForCinemas([cinema], cinema.coords, 3000, now, { url: 'https://proxy.example/shows' }, { fetchImpl: badFetch as unknown as typeof fetch });
      expect(fallback['node/42'].source).toBe('simulated');
      expect(fallback['node/42'].screenings.length).toBeGreaterThanOrEqual(5);
    });

    it('builds external verification URL from website or google search fallback', () => {
      expect(buildVerifyShowtimesUrl({ ...cinema, website: 'https://metro.example' })).toBe('https://metro.example');
      expect(buildVerifyShowtimesUrl(cinema)).toContain('Metro%20Filmhouse%20showtimes');
    });
  });
  ```

  `src/lib/ranking.test.ts`:
  ```ts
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
      ];
      const ranked = rankDrinkTargets(venues, user, now);
      expect(ranked.map((r) => r.venue.name)).toEqual(['Verified Open', 'Closer Unconfirmed']);
    });

    it('skips cinema shows starting sooner than travel buffer and ranks reachable cinemas by distance', () => {
      const now = new Date('2026-12-08T19:00:00');
      // ~2 km north -> ~29 min walk -> buffer 29 min -> earliest catchable is 19:29
      const farCinema: Venue = { osmId: 'c1', name: 'North Arthouse', mode: 'cinema', coords: { lat: 40.7664, lng: -73.9857 } };
      const doneCinema: Venue = { osmId: 'c2', name: 'Closed Screen', mode: 'cinema', coords: { lat: 40.7490, lng: -73.9857 } };
      const ranked = rankCinemaTargets(
        [doneCinema, farCinema],
        {
          c1: {
            source: 'simulated',
            screenings: [
              { title: 'Too Soon', format: '35mm', startTime: new Date('2026-12-08T19:08:00'), runtimeMinutes: 100 },
              { title: 'Catchable Feature', format: 'DCP', startTime: new Date('2026-12-08T19:45:00'), runtimeMinutes: 110 },
            ],
          },
          c2: {
            source: 'simulated',
            screenings: [{ title: 'Already Started', format: 'Standard', startTime: new Date('2026-12-08T18:50:00'), runtimeMinutes: 95 }],
          },
        },
        user,
        now,
      );
      expect(ranked).toHaveLength(1);
      expect(ranked[0].venue.name).toBe('North Arthouse');
      expect(ranked[0].nextScreening?.title).toBe('Catchable Feature');
    });
  });
  ```

- [ ] **Step 2: Run tests to verify they fail**

  Run: `npx vitest run src/lib/showtimes.test.ts src/lib/ranking.test.ts`
  Expected: FAIL with modules not found.

- [ ] **Step 3: Implement `src/lib/showtimes.ts` and `src/lib/ranking.ts`**

  - `src/lib/showtimes.ts`:
    - Curated cinephile catalog (~18 films with title, format, runtimeMinutes), FNV-1a hash seeded by `${osmId}:${YYYY-MM-DD}` producing 6 sorted screenings across `11:30`–`23:15` on `date`.
    - Proxy fetch caches normalized raw proxy response per `${lat.toFixed(3)},${lng.toFixed(3)}:${radiusMeters}:${YYYY-MM-DD}` in `sessionStorage` when provided; validates `startTimeIso` into `Date` and skips invalid entries; matches by `osmId` first, then case-insensitive trimmed `name`.
    - `buildVerifyShowtimesUrl`: validate `/^https?:\/\//i` on `venue.website` before returning it, else `https://www.google.com/search?q=${encodeURIComponent(`${venue.name} showtimes`)}`.
  - `src/lib/ranking.ts`:
    - `rankDrinkTargets`: compute distance, bearing, walkMinutes, `evaluateOpeningHours`; exclude `'closed'`; sort `verified_open` before `unconfirmed`, tie-breaking by `distanceMeters` ascending.
    - `rankCinemaTargets`: compute distance, bearing, walkMinutes, `travelBufferMinutes = cinemaArrivalBufferMinutes(distanceMeters)`; select earliest screening where `screening.startTime.getTime() >= now.getTime() + travelBufferMinutes * 60_000`; exclude cinemas with no catchable screening; sort by `distanceMeters` ascending.

- [ ] **Step 4: Run tests to verify they pass**

  Run: `npx vitest run src/lib/showtimes.test.ts src/lib/ranking.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/showtimes.ts src/lib/ranking.ts src/lib/showtimes.test.ts src/lib/ranking.test.ts
git commit -m "feat: add showtimes provider, deterministic catalog, and target ranking"
```

---

### Task 5: Geolocation & Cross-Platform Compass Heading Hooks

**Files:**
- Create: `src/hooks/useGeolocation.ts`
- Create: `src/hooks/useCompassHeading.ts`
- Test: `src/hooks/useCompassHeading.test.tsx`

**Interfaces:**
- Consumes: `Coordinates` (`src/lib/types.ts`), `stepSmoothedAngle` (`src/lib/geo.ts`)
- Produces (`src/hooks/useGeolocation.ts`):
  - `export interface GeolocationState { coords: Coordinates | null; source: 'gps' | 'manual' | 'none'; status: 'locating' | 'ready' | 'denied' | 'unavailable'; errorMessage?: string; }`
  - `useGeolocation(manualCoords: Coordinates | null): GeolocationState`
- Produces (`src/hooks/useCompassHeading.ts`):
  - `export interface CompassHeadingState { headingDegrees: number | null; mode: 'live' | 'north-up'; needsPermission: boolean; permissionDenied: boolean; requestPermission: () => Promise<void>; }`
  - `useCompassHeading(): CompassHeadingState`

- [ ] **Step 1: Write the failing test `src/hooks/useCompassHeading.test.tsx`**

```tsx
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCompassHeading } from './useCompassHeading';

describe('useCompassHeading', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to north-up mode when no sensor events arrive', () => {
    const { result } = renderHook(() => useCompassHeading());
    expect(result.current.mode).toBe('north-up');
    expect(result.current.headingDegrees).toBeNull();
  });

  it('switches to live mode on iOS webkitCompassHeading and Android deviceorientationabsolute', () => {
    const { result } = renderHook(() => useCompassHeading());

    act(() => {
      const evt = new Event('deviceorientation') as Event & { webkitCompassHeading?: number };
      evt.webkitCompassHeading = 90;
      window.dispatchEvent(evt);
    });
    expect(result.current.mode).toBe('live');
    expect(result.current.headingDegrees).toBe(90);

    act(() => {
      const absEvt = new Event('deviceorientationabsolute') as Event & { alpha?: number; absolute?: boolean };
      absEvt.alpha = 270; // 360 - 270 = 90
      absEvt.absolute = true;
      window.dispatchEvent(absEvt);
    });
    expect(result.current.headingDegrees).toBe(90);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

  Run: `npx vitest run src/hooks/useCompassHeading.test.tsx`
  Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/hooks/useGeolocation.ts` and `src/hooks/useCompassHeading.ts`**

  - `useGeolocation`: if `manualCoords` is non-null, immediately return `{ coords: manualCoords, source: 'manual', status: 'ready' }` without fighting GPS updates; otherwise watch `navigator.geolocation.watchPosition` with `{ enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }` and clean up `clearWatch` on unmount.
  - `useCompassHeading`: detect `typeof DeviceOrientationEvent !== 'undefined' && typeof (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission === 'function'`; attach `deviceorientationabsolute` and `deviceorientation` listeners once permitted (or immediately when no `requestPermission` exists); extract `webkitCompassHeading` or `(360 - alpha)` when `absolute`, adjust by `window.screen?.orientation?.angle ?? 0`, normalize `[0, 360)`, and switch `mode` to `'live'`.

- [ ] **Step 4: Run test to verify it passes**

  Run: `npx vitest run src/hooks/useCompassHeading.test.tsx`
  Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useGeolocation.ts src/hooks/useCompassHeading.ts src/hooks/useCompassHeading.test.tsx
git commit -m "feat: add geolocation and cross-platform compass heading hooks"
```

---

### Task 6: Nocturnal Compass UI, Settings Modal & End-to-End Assembly

**Files:**
- Create: `src/components/ModeSelector.tsx`
- Create: `src/components/CompassDial.tsx`
- Create: `src/components/TargetCard.tsx`
- Create: `src/components/SettingsModal.tsx`
- Create: `src/styles.css`
- Modify: `src/App.tsx`
- Modify: `src/main.tsx`
- Test: `src/App.test.tsx`

**Interfaces:**
- Consumes: all types/functions from `src/lib/*` and `src/hooks/*`.
- Produces: complete mobile-first nocturnal Compass UI wired to Overpass, `opening_hours`, deterministic/proxy showtimes, skip-to-next queue, manual search-wider action, external Maps links, manual location presets/coordinates, and optional showtime proxy Settings (`localStorage`).

- [ ] **Step 1: Write failing integration tests in `src/App.test.tsx`**

```tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

describe('Cine Compass App integration', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('switches modes, picks nearest qualifying venue, skips to next, and opens settings', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const body = String(init?.body ?? '');
      if (body.includes('cinema')) {
        return {
          ok: true,
          json: async () => ({
            elements: [
              { type: 'node', id: 101, lat: 40.749, lon: -73.985, tags: { name: 'First Cinema' } },
              { type: 'node', id: 102, lat: 40.752, lon: -73.985, tags: { name: 'Second Cinema' } },
            ],
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          elements: [
            { type: 'node', id: 201, lat: 40.749, lon: -73.985, tags: { name: 'Midnight Bar', opening_hours: '24/7' } },
          ],
        }),
      } as Response;
    });

    // Seed manual location in localStorage so desktop/test runs deterministically without GPS prompt
    localStorage.setItem('cine-compass:manual-coords', JSON.stringify({ lat: 40.7484, lng: -73.9857 }));

    render(<App />);

    await waitFor(() => expect(screen.getByText('First Cinema')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /next nearest/i }));
    expect(screen.getByText('Second Cinema')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^bar$/i }));
    await waitFor(() => expect(screen.getByText('Midnight Bar')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /settings/i }));
    expect(screen.getByLabelText(/showtime proxy url/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

  Run: `npx vitest run src/App.test.tsx`
  Expected: FAIL because full UI and mode switching are not implemented yet.

- [ ] **Step 3: Implement UI components, `src/styles.css`, `src/App.tsx`, and update `src/main.tsx`**

  - `ModeSelector.tsx`: accessible segmented tabs/buttons for `Cinema` (`cinema`), `Bar` (`bar`), `Liquor Store` (`liquor`), with `data-mode` accent styling.
  - `CompassDial.tsx`: responsive SVG compass rose (`N / E / S / W` ticks), smooth continuous rotation via `stepSmoothedAngle`, center distance & bearing readout (`420 m · 135° SE`), `North-Up Mode (no phone compass detected)` pill when `compass.mode === 'north-up'`, and **Enable Live Compass** button when `compass.needsPermission` is true.
  - `TargetCard.tsx`: venue name, address (if present), status badge (`Next show in Xm` / `Open until HH:MM` / `Hours unconfirmed`), cinema screening block (`title`, `format`, local start time, arrival buffer note), **Next Nearest** / **Back to #1** controls, **Search wider** button when `openStatus === 'unconfirmed'` and current radius `< 15000`, **Verify Showtimes** link (cinema mode), and **Open in Google Maps** / **Apple Maps** links.
  - `SettingsModal.tsx`: quick preset cities (New York, London, Bengaluru, Tokyo) + manual lat/lng inputs + **Use Live GPS** button (persisted under `localStorage` key `'cine-compass:manual-coords'`), plus optional **Showtime Proxy URL** & **Bearer Token** persisted under `localStorage` key `'cine-compass:proxy-config'`.
  - `App.tsx`: orchestrates location (`useGeolocation`), compass (`useCompassHeading`), mode state, Overpass fetch + `searchWider` trigger, showtimes fetch, ranking, candidate index (`skip`), loading/empty/error states (including a clear **Set Location Manually** prompt when GPS is denied/unavailable), and Settings modal.
  - `styles.css`: nocturnal dark palette (`#090b10` obsidian canvas, distinct CSS custom property accents `--accent` per mode: `#f5b041` cinema gold, `#34d399` bar emerald, `#fb7185` liquor rose-copper), crisp mobile-first typography, zero horizontal overflow.

- [ ] **Step 4: Run full test suite and production build**

  Run: `npm test && npm run build`
  Expected: All unit & integration tests pass, `tsc` passes cleanly, `dist/` builds cleanly.

- [ ] **Step 5: Commit**

```bash
git add src/components/ModeSelector.tsx src/components/CompassDial.tsx src/components/TargetCard.tsx src/components/SettingsModal.tsx src/styles.css src/App.tsx src/main.tsx src/App.test.tsx
git commit -m "feat: implement nocturnal compass UI, mode switching, and settings"
```
