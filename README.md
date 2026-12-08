# Cine Compass

A mobile-first pocket compass web app that points cinephiles toward the nearest cinema theatre with a catchable upcoming showtime — plus an optional **Looking for something else?** toggle to locate nearby open **bars** or **liquor stores**.

Built as a 100% static TypeScript + React app with zero required backend servers or API keys, designed for one-click GitHub Pages hosting.

## Features

- **Cinema-first discovery:** Defaults to nearby cinema theatres from OpenStreetMap (Overpass API) and filters to shows starting after your walking + arrival buffer (`max(10 min, ceil(distance / 70m))`), capped to a 6-hour lookahead window.
- **Drinks fallback:** Tap **Looking for something else?** to switch to **Bar** (`amenity=bar|pub`) or **Liquor Store** (`shop=alcohol`), evaluating OSM `opening_hours` in-browser (including overnight shifts and `PH` holiday rules) so verified-open spots rank ahead of unconfirmed hours.
- **Cross-platform compass UI:** Uses `webkitCompassHeading` (with explicit permission button on iOS 13+) and `deviceorientationabsolute` on Android Chrome over HTTPS, smoothly interpolating across `359° <-> 0°`, and falling back to a **North-Up Mode** bearing dial on desktop.
- **India-first presets & manual testing:** Includes quick city presets for **Bengaluru**, **Mumbai**, **Delhi**, **Hyderabad**, **Chennai**, **Kolkata**, **Pune**, and **Kochi**, custom coordinate entry, one-tap **Next Nearest** / **Search wider**, and external Google/Apple Maps directions links.
- **Optional live showtime proxy:** Uses deterministic seeded demo schedules out of the box, with a Settings option (`localStorage`) to connect your own live showtimes JSON proxy.

## Quick Start

Requires Node.js 22+ and npm.

```bash
npm install
npm run dev
```

Run tests and production build:

```bash
npm test
npm run build
```

## Project Structure

```text
src/
  lib/
    geo.ts          # Haversine distance, forward bearing, shortest-delta smoothing, Maps URLs
    hours.ts        # In-browser OpenStreetMap opening_hours evaluation
    overpass.ts     # Overpass QL queries, mirror fallback, radius expansion, sessionStorage cache
    showtimes.ts    # Deterministic demo schedule + optional batch GET proxy adapter
    ranking.ts      # Cinema reachability and verified-open / unconfirmed drink ranking
  hooks/
    useGeolocation.ts     # watchPosition with transient-timeout retention and manual override
    useCompassHeading.ts  # iOS/Android magnetometer heading + North-Up fallback
  components/
    CompassDial.tsx       # Precision bezel, rotating cardinal rose, smoothed needle, telemetry
    ModeSelector.tsx      # Cinema primary selector + Looking for something else? disclosure
    TargetCard.tsx        # Locked venue card, screening/hours status, skip, Maps handoff
    SettingsModal.tsx     # Indian city presets, manual coordinates, optional proxy config
docs/
  superpowers/            # Design specification and implementation plan
.github/
  workflows/deploy.yml    # Automated test, build, and GitHub Pages deployment on main
```

## Optional Live Showtimes Proxy

Because static sites on GitHub Pages cannot safely store private API keys and commercial showtime APIs block browser CORS, Cine Compass ships with deterministic demo schedules and a **Verify Showtimes** external link.

If you host a lightweight proxy (e.g. a Cloudflare Worker wrapping SerpApi or a regional feed), enter its URL (and optional Bearer token) in **Settings**:

- **Request:** `GET <proxyUrl>?lat=<lat>&lng=<lng>&radius=<meters>&date=<YYYY-MM-DD>`
- **Optional Header:** `Authorization: Bearer <token>`
- **Expected JSON Response:**

```json
{
  "cinemas": [
    {
      "osmId": "node/123456",
      "name": "Example Cinema",
      "screenings": [
        {
          "title": "Film Title",
          "format": "35mm",
          "startTimeIso": "2026-12-08T19:30:00",
          "runtimeMinutes": 110
        }
      ]
    }
  ]
}
```

Cinemas match by `osmId` first, then normalized case-insensitive `name`, falling back cleanly to the demo schedule if unmatched or unreachable.

## Deploying to GitHub Pages

1. In your GitHub repository, open **Settings → Pages** and set **Source** to **GitHub Actions** (the workflow also runs `actions/configure-pages@v5`).
2. Merge your changes into `main`.
3. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs `npm ci`, `npm test`, and `npm run build`, then deploys `dist/` using relative `./` asset paths (compatible with both `<user>.github.io/<repo>/` and custom domains).

## Browser & Sensor Notes

- Mobile browsers require **HTTPS** (provided automatically by GitHub Pages and `localhost` during local development) for Geolocation and `DeviceOrientationEvent`.
- Desktop browsers without magnetometers automatically render **North-Up Mode** with true compass bearing and distance.

## Author

Built by **Satya K** — [Portfolio](https://srisatyalokesh.is-a.dev) | [GitHub](https://github.com/SriSatyaLokesh)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, test expectations, and Pull Request guidelines.

## License

MIT — see [LICENSE](LICENSE).
