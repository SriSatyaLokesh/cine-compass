import { useEffect, useMemo, useRef, useState } from 'react';
import { CompassDial } from './components/CompassDial';
import { ModeSelector } from './components/ModeSelector';
import { SettingsModal } from './components/SettingsModal';
import { TargetCard } from './components/TargetCard';
import { useGeolocation } from './hooks/useGeolocation';
import { formatDistance, haversineDistanceMeters } from './lib/geo';
import { fetchNearbyVenues, isAbortError, RADIUS_STEPS_METERS } from './lib/overpass';
import { rankCinemaTargets, rankDrinkTargets } from './lib/ranking';
import { fetchShowtimesForCinemas, type ShowtimeProxyConfig } from './lib/showtimes';
import type { Coordinates, Screening, Venue, VenueMode } from './lib/types';

const MANUAL_COORDS_KEY = 'cine-compass:manual-coords';
const PROXY_CONFIG_KEY = 'cine-compass:proxy-config';

interface FetchedState {
  mode: VenueMode;
  coords: Coordinates;
  venues: Venue[];
  radiusMeters: number;
  showtimes: Record<string, { screenings: Screening[]; source: 'live' | 'simulated' }>;
}

function readStoredCoords(): Coordinates | null {
  try {
    const raw = localStorage.getItem(MANUAL_COORDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Coordinates>;
    if (
      typeof parsed.lat === 'number' &&
      Number.isFinite(parsed.lat) &&
      typeof parsed.lng === 'number' &&
      Number.isFinite(parsed.lng)
    ) {
      return { lat: parsed.lat, lng: parsed.lng };
    }
    return null;
  } catch {
    return null;
  }
}

function readStoredProxyConfig(): ShowtimeProxyConfig | undefined {
  try {
    const raw = localStorage.getItem(PROXY_CONFIG_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<ShowtimeProxyConfig>;
    const url = typeof parsed.url === 'string' ? parsed.url.trim() : '';
    if (!url) return undefined;
    const bearerToken =
      typeof parsed.bearerToken === 'string' && parsed.bearerToken.trim()
        ? parsed.bearerToken.trim()
        : undefined;
    return { url, bearerToken };
  } catch {
    return undefined;
  }
}

function formatLocationLabel(
  coords: Coordinates | null,
  source: 'gps' | 'manual' | 'none',
  status: 'locating' | 'ready' | 'denied' | 'unavailable',
): string {
  if (coords) {
    const prefix = source === 'manual' ? 'Manual' : 'GPS';
    return `${prefix} ${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)}`;
  }
  if (status === 'locating') return 'Acquiring GPS signal…';
  if (status === 'denied') return 'GPS permission denied';
  return 'GPS unavailable';
}

export default function App() {
  const [mode, setMode] = useState<VenueMode>('cinema');
  const [manualCoords, setManualCoords] = useState<Coordinates | null>(() => readStoredCoords());
  const [proxyConfig, setProxyConfig] = useState<ShowtimeProxyConfig | undefined>(() =>
    readStoredProxyConfig(),
  );
  const [startRadiusMeters, setStartRadiusMeters] = useState<number>(RADIUS_STEPS_METERS[0]);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fetched, setFetched] = useState<FetchedState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const geo = useGeolocation(manualCoords);

  const coordsRef = useRef<Coordinates | null>(geo.coords);
  useEffect(() => {
    coordsRef.current = geo.coords;
  }, [geo.coords]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const coordKey = geo.coords ? `${geo.coords.lat.toFixed(3)},${geo.coords.lng.toFixed(3)}` : null;
  const proxyUrl = proxyConfig?.url;
  const proxyToken = proxyConfig?.bearerToken;

  useEffect(() => {
    const coords = coordsRef.current;
    if (!coordKey || !coords) {
      setFetched(null);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const run = async () => {
      try {
        const now = new Date();
        const proxy = proxyUrl ? { url: proxyUrl, bearerToken: proxyToken } : undefined;
        let showtimes: FetchedState['showtimes'] = {};

        const discovery = await fetchNearbyVenues(mode, coords, {
          startRadiusMeters,
          signal: controller.signal,
          isAcceptable: async (venues, radiusMeters) => {
            if (controller.signal.aborted) return true;
            if (mode === 'cinema') {
              if (venues.length === 0) {
                showtimes = {};
                return false;
              }
              showtimes = await fetchShowtimesForCinemas(venues, coords, radiusMeters, now, proxy, {
                signal: controller.signal,
              });
              return rankCinemaTargets(venues, showtimes, coords, now).length > 0;
            }
            return rankDrinkTargets(venues, coords, now).length > 0;
          },
        });

        if (controller.signal.aborted) return;

        setFetched({
          mode,
          coords,
          venues: discovery.venues,
          radiusMeters: discovery.radiusMeters,
          showtimes,
        });
        setNowMs(now.getTime());
        setCandidateIndex(0);
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setError(err instanceof Error ? err.message : 'Unable to reach venue directory.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void run();
    return () => {
      controller.abort();
    };
  }, [mode, coordKey, startRadiusMeters, proxyUrl, proxyToken, retryNonce]);

  const activeData =
    fetched &&
    fetched.mode === mode &&
    geo.coords !== null &&
    haversineDistanceMeters(fetched.coords, geo.coords) < fetched.radiusMeters
      ? fetched
      : null;

  const targets = useMemo(() => {
    if (!geo.coords || !activeData) return [];
    const now = new Date(nowMs);
    return mode === 'cinema'
      ? rankCinemaTargets(activeData.venues, activeData.showtimes, geo.coords, now)
      : rankDrinkTargets(activeData.venues, geo.coords, now);
  }, [geo.coords, activeData, mode, nowMs]);

  const safeIndex = targets.length > 0 ? candidateIndex % targets.length : 0;
  const activeTarget = targets[safeIndex] ?? null;
  const currentRadiusMeters = activeData?.radiusMeters ?? startRadiusMeters;

  const handleModeChange = (nextMode: VenueMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setStartRadiusMeters(RADIUS_STEPS_METERS[0]);
    setCandidateIndex(0);
  };

  const handleSaveManualCoords = (coords: Coordinates) => {
    try {
      localStorage.setItem(MANUAL_COORDS_KEY, JSON.stringify(coords));
    } catch {
      // Ignore storage failures in private mode.
    }
    setManualCoords(coords);
    setStartRadiusMeters(RADIUS_STEPS_METERS[0]);
    setCandidateIndex(0);
  };

  const handleUseLiveGps = () => {
    try {
      localStorage.removeItem(MANUAL_COORDS_KEY);
    } catch {
      // Ignore storage failures.
    }
    setManualCoords(null);
    geo.retryGps();
    setStartRadiusMeters(RADIUS_STEPS_METERS[0]);
    setCandidateIndex(0);
  };

  const handleSaveProxyConfig = (config: ShowtimeProxyConfig | undefined) => {
    try {
      if (config) {
        localStorage.setItem(PROXY_CONFIG_KEY, JSON.stringify(config));
      } else {
        localStorage.removeItem(PROXY_CONFIG_KEY);
      }
    } catch {
      // Ignore storage failures.
    }
    setProxyConfig(config);
  };

  const handleSearchWider = () => {
    const nextStep = RADIUS_STEPS_METERS.find((r) => r > currentRadiusMeters);
    if (nextStep) {
      setStartRadiusMeters(nextStep);
      setCandidateIndex(0);
    }
  };

  const renderBody = () => {
    if (!geo.coords) {
      return (
        <section className="state-panel" aria-live="polite">
          <h2 className="state-title">
            {geo.status === 'locating' ? 'Locating your position' : 'Location needed'}
          </h2>
          <p className="state-copy">
            {geo.status === 'locating'
              ? 'Waiting for GPS lock. You can also choose a city or enter coordinates manually.'
              : geo.errorMessage ||
                'Device GPS is unavailable or blocked. Set a manual location to aim the compass.'}
          </p>
          <div className="action-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setSettingsOpen(true)}
            >
              Set Location Manually
            </button>
          </div>
        </section>
      );
    }

    if (error) {
      return (
        <section className="state-panel state-panel--error" role="alert">
          <h2 className="state-title">Could not load nearby venues</h2>
          <p className="state-copy">{error}</p>
          <div className="action-row">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setRetryNonce((n) => n + 1)}
            >
              Try Again
            </button>
            <button
              type="button"
              className="btn btn--quiet"
              onClick={() => setSettingsOpen(true)}
            >
              Set Location Manually
            </button>
          </div>
        </section>
      );
    }

    if (!activeData) {
      return (
        <section className="state-panel" aria-live="polite">
          <h2 className="state-title">Scanning nearby venues</h2>
          <p className="state-copy">
            Checking OpenStreetMap within {formatDistance(startRadiusMeters)}.
          </p>
        </section>
      );
    }

    if (!activeTarget) {
      const categoryPlural =
        mode === 'cinema' ? 'cinemas' : mode === 'bar' ? 'bars' : 'liquor stores';
      const emptyMessage =
        activeData.venues.length === 0
          ? `No ${categoryPlural} found within ${formatDistance(currentRadiusMeters)}.`
          : mode === 'cinema'
            ? `No catchable screenings remain tonight across ${activeData.venues.length} nearby cinemas.`
            : `All ${activeData.venues.length} nearby ${categoryPlural} appear closed right now.`;

      return (
        <section className="state-panel" aria-live="polite">
          <h2 className="state-title">No qualifying venue nearby</h2>
          <p className="state-copy">{emptyMessage}</p>
          <div className="action-row">
            {currentRadiusMeters < 15000 ? (
              <button type="button" className="btn btn--primary" onClick={handleSearchWider}>
                Search wider
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setSettingsOpen(true)}
            >
              Set Location Manually
            </button>
          </div>
        </section>
      );
    }

    return (
      <TargetCard
        target={activeTarget}
        mode={mode}
        candidateIndex={safeIndex}
        totalCandidates={targets.length}
        searchRadiusMeters={currentRadiusMeters}
        isFetching={loading}
        nowMs={nowMs}
        onNextNearest={() => setCandidateIndex((i) => (i + 1) % targets.length)}
        onResetToFirst={() => setCandidateIndex(0)}
        onSearchWider={handleSearchWider}
      />
    );
  };

  return (
    <div className="app-shell" data-mode={mode}>
      <div className="app-column">
        <header className="top-bar">
          <div className="brand-group">
            <h1 className="app-title">Cine Compass</h1>
            <p className="location-readout">
              {formatLocationLabel(geo.coords, geo.source, geo.status)}
            </p>
          </div>

          <button
            type="button"
            className="settings-trigger"
            aria-label="Settings"
            onClick={() => setSettingsOpen(true)}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <circle cx="9" cy="9" r="2.5" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="M9 1.75v1.5M9 14.75v1.5M1.75 9h1.5M14.75 9h1.5M3.87 3.87l1.06 1.06M13.07 13.07l1.06 1.06M14.13 3.87l-1.06 1.06M4.93 13.07l-1.06 1.06"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            <span>Settings</span>
          </button>
        </header>

        <ModeSelector mode={mode} onChange={handleModeChange} />

        <main>
          <CompassDial target={activeTarget} isLoading={loading} />
          {renderBody()}
        </main>

        <footer className="app-footer" aria-label="About the developer">
          <span className="footer-credit">Built by Satya K</span>
          <nav className="footer-links" aria-label="Developer links">
            <a
              className="footer-link"
              href="https://srisatyalokesh.is-a.dev"
              target="_blank"
              rel="noopener noreferrer"
            >
              Developer Portfolio
            </a>
            <a
              className="footer-link"
              href="https://github.com/SriSatyaLokesh/cine-compass"
              target="_blank"
              rel="noopener noreferrer"
            >
              Open Source Repo
            </a>
          </nav>
        </footer>
      </div>

      <SettingsModal
        open={settingsOpen}
        manualCoords={manualCoords}
        proxyConfig={proxyConfig}
        onClose={() => setSettingsOpen(false)}
        onSaveManualCoords={handleSaveManualCoords}
        onUseLiveGps={handleUseLiveGps}
        onSaveProxyConfig={handleSaveProxyConfig}
      />
    </div>
  );
}
