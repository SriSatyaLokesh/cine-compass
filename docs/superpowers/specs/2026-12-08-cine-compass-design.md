# Cine Compass — Design Document

**Date:** 2026-12-08  
**Status:** Ready for User Approval  
**Target Branches:** `main` (GitHub Pages deployment branch) + new feature branch created from `main` for implementation

---

## 1. Intent & Why

Cinephiles and night-out explorers often want a spontaneous answer to *"Where is the nearest place I can go right now, and which direction do I walk?"* Instead of digging through map pins, lists, and multi-step routing apps, **Cine Compass** turns the phone (or browser) into a focused, single-purpose compass that automatically locks onto the nearest qualifying destination and points the user there.

Originally conceived for cinephiles chasing the next catchable movie screening nearby, the app supports three user-selected modes—**Cinema Theatre**, **Bar**, and **Liquor Store**—tailoring "available right now" to each category.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **One-tap mode selection:** Switch seamlessly between **Cinema Theatre**, **Bar**, and **Liquor Store**.
- **Automatic nearest-qualifying target:** Immediately pick and lock onto the nearest venue that is actually usable right now (a catchable upcoming show for cinemas; currently open for bars and liquor stores).
- **Compass-first navigation:** Display a responsive, readable compass UI showing live directional bearing (relative to phone heading on mobile, or North-up bearing on desktop) and real-time distance.
- **Cinephile-aware cinema details:** Show the selected theatre's name, distance, next catchable screening (title, format, start time, and estimated arrival buffer), plus quick access to verify live tickets externally.
- **One-tap escape hatch & routing:** Allow skipping to the 2nd/3rd nearest qualifying spot, and provide a one-tap handoff to Google/Apple Maps for street-level turn-by-turn directions.
- **Complete GitHub Pages deployment:** Build as a static web app with automated GitHub Actions deployment to GitHub Pages (HTTPS out of the box, zero backend or API keys required).

### Non-Goals
- No backend server, user authentication, saved favorites, or social features.
- No embedded street-map tile viewer or turn-by-turn street routing engine inside the app.
- No in-app ticket purchasing or seat selection.
- No bundled secret API keys (SerpApi, MovieGlu, or Google Cloud keys).

### Anti-Goals
- **Not a cluttered map clone:** The compass dial is the hero interface, not a tiny widget next to a crowded map.
- **Never send someone to a missed show:** Do not lock onto a screening starting sooner than the user can reach it.
- **Never silently dead-end in sparse areas:** If OpenStreetMap lacks `opening_hours` for nearby bars/liquor stores, surface them clearly as "Hours unconfirmed" behind verified-open spots rather than showing an empty screen.
- **No jittery or disorienting needle:** Smooth angular transitions across the `359° ↔ 0°` boundary.

---

## 3. Constraints

1. **Static GitHub Pages Hosting:** Only HTML, CSS, and client-side JS can be deployed. Private API keys cannot be embedded safely, and CORS-blocked APIs (such as SerpApi) cannot be called directly from the browser.
2. **No Free Universal Live Showtime API:** OpenStreetMap provides free CORS-enabled venue locations and `opening_hours`, but does not provide movie showtimes.
3. **Browser Sensor & Permission Rules:**
   - Geolocation and `DeviceOrientationEvent` require HTTPS (provided automatically by GitHub Pages, and `localhost` during local dev).
   - iOS 13+ Safari requires an explicit user tap (`DeviceOrientationEvent.requestPermission()`) to access `webkitCompassHeading`.
   - Desktop browsers generally provide GPS/IP location without magnetometer compass headings.

---

## 4. Approaches Considered

### Approach 1: Pure GitHub Pages Static App (Selected)
- **How it works:** Everything runs client-side in a single static app deployed to GitHub Pages. Nearby cinemas, bars, and liquor stores are fetched directly from OpenStreetMap's Overpass API, `opening_hours` are parsed in-browser, and nearby cinemas are paired with deterministic realistic showtime schedules (plus a one-tap link to check live tickets externally and an optional Settings field to connect a custom showtimes proxy URL later).
- **Tradeoffs:** $0 cost, zero external servers, zero API keys, and works immediately for anyone opening the GitHub Pages URL. Tradeoff is that cinema showtimes are simulated out of the box unless the user connects a proxy URL, and some OSM venues lack `opening_hours` tags.

### Approach 2: GitHub Pages + Lightweight Serverless Proxy
- **How it works:** Static frontend on GitHub Pages talking to a separate free-tier Cloudflare Worker/Vercel Function holding Google Places and SerpApi keys for live `openNow` status and live Google Showtimes.
- **Tradeoffs:** Provides genuine live showtimes and near-100% accurate hours, but breaks the single-deploy GitHub Pages constraint, requires managing external hosting/keys, and is subject to free-tier quotas (e.g., 250 SerpApi searches/month).

### Approach 3: GitHub Pages + Domain-Restricted Google Places JS SDK
- **How it works:** Pure static app using Google's browser Places library locked to `*.github.io`, paired with fallback showtimes.
- **Tradeoffs:** Improves open-hours accuracy without a proxy, but requires a Google Cloud billing account/API key setup and still cannot fetch movie showtimes.

**Why Approach 1 was chosen:** It delivers a complete, self-contained GitHub Pages web app that works immediately with no external accounts or keys, while keeping the showtime provider behind a clean adapter interface so a live proxy can be plugged in later without rewriting the app.

---

## 5. System Design & Behavior

### 5.1 Decided by User
- **Three user-selectable modes:** `Cinema Theatre`, `Bar`, and `Liquor Store`.
- **Automatic lock-on:** Pick the nearest qualifying venue automatically and guide the user there with the compass UI.
- **Edge-case behaviors:**
  - Cinema mode filters to shows the user can realistically reach in time.
  - Bar and liquor store modes filter out venues known to be closed right now.
  - One-tap skip to the next-nearest qualifying venue.
  - One-tap external Maps directions fallback.
- **Deployment:** Complete static web app deployable on GitHub Pages, with `main` as the base/deployment branch and implementation developed on a new branch created from `main`.

### 5.2 Design Calls (Proposed Defaults — Subject to User Review)

#### Tech Stack & Deployment *(Our Call)*
- **Vite + React + TypeScript** producing a static `dist/` bundle with configurable `base` path for GitHub Pages (`vite.config.ts`).
- **GitHub Actions workflow** (`.github/workflows/deploy.yml`) triggered on pushes to `main` (and `workflow_dispatch`) deploying `dist/` to GitHub Pages.
- **OSM `opening_hours` npm package** for accurate browser-side evaluation of OpenStreetMap `opening_hours` strings (including overnight bar hours like `18:00-02:00`).
- **Vitest + Testing Library** for unit tests of geometry, filtering, ranking, showtime generation, and state transitions.

#### Venue Discovery & Open-Hours Filtering *(Our Call)*
- **Overpass Query:** Query `overpass-api.de/api/interpreter` (with fallback mirror support if rate-limited/timed out) for:
  - Cinema: `node|way|relation["amenity"="cinema"]`
  - Bar: `node|way|relation["amenity"~"^(bar|pub)$"]` *(including `pub` improves coverage across UK/India/EU while staying focused on drinking venues)*
  - Liquor Store: `node|way|relation["shop"="alcohol"]`
  - Request `out center tags;` so ways/relations include single center coordinates.
- **Expanding Search Radius:** Start at `3,000 m`; automatically expand to `8,000 m` and then `15,000 m` **only when zero qualifying candidates (neither Tier 1 nor Tier 2) are found** in the current radius. Stopping on Tier 2 avoids routing users 10+ km away in areas where nearby venues simply lack OSM `opening_hours` tags; if the selected venue is `Hours unconfirmed`, expose a one-tap **"Search wider"** action so the user can manually check further out for a verified-open spot.
- **Session Caching:** Cache normalized Overpass responses in `sessionStorage` keyed by rounded coordinates (`~200 m` grid), category, and radius to avoid `429` rate-limit failures when switching modes or refreshing.
- **Open-Now Ranking Rule (Bars & Liquor Stores):**
  1. **Tier 1 (Verified Open):** `opening_hours` parses as currently open → show closing time (`Open until 01:00`).
  2. **Tier 2 (Hours Unconfirmed):** No `opening_hours` tag in OSM → clearly badged `Hours unconfirmed`, ranked behind verified-open places (or shown if no verified-open venue exists nearby).
  3. **Excluded:** Venues whose `opening_hours` evaluate as closed right now (or unparseable closed states) are skipped, with a clear empty-state message + option to expand radius or view closed venues if nothing is open nearby.

#### Cinema Showtimes & Reachability Logic *(Our Call)*
- **Catchable Show Buffer:** Estimate travel lead time as `max(10, ceil(distanceMeters / 70))` minutes (roughly brisk walking pace of ~4.2 km/h, minimum 10-minute ticket/arrival buffer).
- **Simulated Showtime Provider (Default):** For each real cinema returned by Overpass, deterministically generate a realistic cinephile-leaning daily schedule (e.g., 5–7 screenings across the day/evening with film title, runtime, format such as `35mm`, `DCP`, `IMAX`, `Standard`, and start times) seeded by the cinema's OSM ID + local date string so showtimes remain consistent if the user reloads or skips and comes back.
- **Target Selection:** For each nearby cinema, find the earliest screening starting at `>= now + travelBufferMinutes`. Rank cinemas by straight-line distance among those with at least one catchable show remaining today.
- **Optional Live Showtime Hook:** A `ShowtimeProvider` interface supports an optional user-configured JSON proxy URL (and optional Bearer token) stored in `localStorage` via a lightweight Settings drawer. When configured, it makes one batch request per location + date (`GET <proxyUrl>?lat=<lat>&lng=<lng>&radius=<meters>&date=<YYYY-MM-DD>`, cached in `sessionStorage`) expecting JSON `{ cinemas: [{ osmId?: string, name: string, screenings: [{ title: string, format?: string, startTimeIso: string, runtimeMinutes?: number }] }] }`, matching by `osmId` then normalized `name`, and falling back to the simulated schedule if unreachable or unmatched.
- **External Verification Link:** Each cinema card includes a **"Verify Showtimes"** link opening the venue's OSM `website` tag (if present) or a prefilled Google search for `"<cinema name> showtimes"`.

#### Compass Navigation & Sensor Handling *(Our Call)*
- **Geometry:** Pure functions for Haversine distance (`m` / `km`) and initial forward azimuth bearing (`0°–360°` clockwise from true North).
- **Mobile Live Compass:**
  - Show an explicit **"Enable Live Compass"** button when `DeviceOrientationEvent.requestPermission` exists (iOS 13+) or before sensor lock.
  - Listen to `deviceorientationabsolute` first (Android Chrome: `360 - event.alpha`), falling back to `deviceorientation` (`event.webkitCompassHeading` on iOS, or `event.alpha` when `event.absolute === true`).
  - Adjust heading for `screen.orientation.angle` (portrait/landscape).
  - Smooth needle rotation using shortest-arc angular delta interpolation so crossing `359° ↔ 0°` never spins backward.
  - **Needle rotation:** `relativeBearing = (targetBearing - deviceHeading + 360) % 360` (points directly toward the destination relative to the direction the user is facing).
- **Desktop / Sensor-Unavailable Fallback:** When no absolute compass heading is available, switch seamlessly to a **North-Up Bearing Dial** labeled `North-Up Mode (no phone compass detected)` showing the cardinal compass rose and target bearing arrow (e.g., `135° SE · 640 m`).
- **Location Handling & Demo/Manual Override:** Use `navigator.geolocation.watchPosition` (`enableHighAccuracy: true`) so distance and bearing update live as the user walks. Include a **"Set Location Manually"** fallback (city/coordinate presets or lat/lng input) in case GPS permission is denied or the user is testing on desktop.

#### UI Structure & Visual Direction *(Our Call)*
- **Layout:** Mobile-first, single-screen nocturnal viewport:
  1. **Top Bar:** App title (`Cine Compass`), mode selector pills (`Cinema` | `Bar` | `Liquor Store`), plus compact GPS status / Settings button.
  2. **Hero Compass Dial:** Large high-contrast SVG compass ring with cardinal ticks, animated directional needle, degree readout, and live distance (`420 m` / `1.4 km`) + walking ETA (`~6 min walk`).
  3. **Locked Destination Card:** Venue name, status badge (`Next show in 24m` / `Open until 02:00` / `Hours unconfirmed`), cinema screening details (movie title, format, showtime) when in Cinema mode, and action buttons:
     - **Skip / Next Nearest** (cycles through ranked candidates, with option to jump back to #1)
     - **Verify Showtimes** (Cinema mode external link)
     - **Open in Maps** (deep link to Google Maps directions `destination=lat,lng`, plus Apple Maps option)
- **Visual Aesthetic:** Deep obsidian nocturnal palette with distinct mode accents (warm cinema amber/gold for Cinema, neon emerald for Bar, copper/amber-rose for Liquor Store) and clear typography legible outdoors at night.

---

## 6. Left to the Builder

- Exact styling tokens, SVG compass artwork, and micro-animations within the nocturnal mobile-first direction.
- Exact Overpass mirror fallback list and timeout/retry thresholds.
- Exact curated cinephile film catalog used by the deterministic showtime generator.
- Exact empty-state copy when no venues exist within 15 km or all nearby venues are closed / done for the night.
- Exact Vite `base` configuration strategy (e.g., `base: './'` or repository-name `VITE_BASE_PATH` env var in GitHub Actions) so GitHub Pages assets resolve cleanly under both custom domains and `username.github.io/repo-name/`.
