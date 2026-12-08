import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ShowtimeProxyConfig } from '../lib/showtimes';
import type { Coordinates } from '../lib/types';

interface SettingsModalProps {
  open: boolean;
  manualCoords: Coordinates | null;
  proxyConfig?: ShowtimeProxyConfig;
  onClose: () => void;
  onSaveManualCoords: (coords: Coordinates) => void;
  onUseLiveGps: () => void;
  onSaveProxyConfig: (config: ShowtimeProxyConfig | undefined) => void;
}

const CITY_PRESETS: readonly { name: string; coords: Coordinates }[] = [
  { name: 'Bengaluru', coords: { lat: 12.9716, lng: 77.5946 } },
  { name: 'Mumbai', coords: { lat: 19.076, lng: 72.8777 } },
  { name: 'Delhi', coords: { lat: 28.6139, lng: 77.209 } },
  { name: 'Hyderabad', coords: { lat: 17.385, lng: 78.4867 } },
  { name: 'Chennai', coords: { lat: 13.0827, lng: 80.2707 } },
  { name: 'Kolkata', coords: { lat: 22.5726, lng: 88.3639 } },
  { name: 'Pune', coords: { lat: 18.5204, lng: 73.8567 } },
  { name: 'Kochi', coords: { lat: 9.9312, lng: 76.2673 } },
];

/** Settings drawer for manual coordinates, city presets, GPS restore, and optional showtime proxy. */
export function SettingsModal({
  open,
  manualCoords,
  proxyConfig,
  onClose,
  onSaveManualCoords,
  onUseLiveGps,
  onSaveProxyConfig,
}: SettingsModalProps) {
  const [latInput, setLatInput] = useState(manualCoords ? String(manualCoords.lat) : '');
  const [lngInput, setLngInput] = useState(manualCoords ? String(manualCoords.lng) : '');
  const [proxyUrl, setProxyUrl] = useState(proxyConfig?.url ?? '');
  const [bearerToken, setBearerToken] = useState(proxyConfig?.bearerToken ?? '');
  const [coordError, setCoordError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ section: 'location' | 'proxy'; message: string } | null>(
    null,
  );
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = open;
    if (!open || wasOpen) return;
    setLatInput(manualCoords ? String(manualCoords.lat) : '');
    setLngInput(manualCoords ? String(manualCoords.lng) : '');
    setProxyUrl(proxyConfig?.url ?? '');
    setBearerToken(proxyConfig?.bearerToken ?? '');
    setCoordError(null);
    setFeedback(null);
  }, [open, manualCoords, proxyConfig]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCoordsSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (latInput.trim() === '' || lngInput.trim() === '') {
      setCoordError('Enter valid latitude (-90 to 90) and longitude (-180 to 180).');
      setFeedback(null);
      return;
    }
    const lat = Number(latInput);
    const lng = Number(lngInput);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      setCoordError('Enter valid latitude (-90 to 90) and longitude (-180 to 180).');
      setFeedback(null);
      return;
    }
    setCoordError(null);
    setFeedback({ section: 'location', message: 'Location updated' });
    onSaveManualCoords({ lat, lng });
  };

  const handlePresetClick = (coords: Coordinates) => {
    setLatInput(String(coords.lat));
    setLngInput(String(coords.lng));
    setCoordError(null);
    setFeedback({ section: 'location', message: 'Location updated' });
    onSaveManualCoords(coords);
  };

  const handleProxySubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedUrl = proxyUrl.trim();
    const trimmedToken = bearerToken.trim();
    if (!trimmedUrl) {
      onSaveProxyConfig(undefined);
      setFeedback({ section: 'proxy', message: 'Proxy settings cleared' });
      return;
    }
    onSaveProxyConfig({
      url: trimmedUrl,
      bearerToken: trimmedToken || undefined,
    });
    setFeedback({ section: 'proxy', message: 'Proxy settings saved' });
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="modal-header">
          <h2 id="settings-title" className="modal-title">
            Settings
          </h2>
          <button
            type="button"
            className="btn btn--secondary modal-close"
            aria-label="Close settings"
            onClick={onClose}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M4.5 4.5l9 9M13.5 4.5l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <section className="settings-section" aria-labelledby="location-heading">
          <h3 id="location-heading" className="section-heading">
            Location override
          </h3>
          <p className="section-note">
            Pick a city preset or enter coordinates when testing away from GPS.
          </p>

          <div className="preset-grid">
            {CITY_PRESETS.map((city) => (
              <button
                key={city.name}
                type="button"
                className="btn btn--secondary"
                onClick={() => handlePresetClick(city.coords)}
              >
                {city.name}
              </button>
            ))}
          </div>

          <form className="field-stack" onSubmit={handleCoordsSubmit}>
            <div className="field-grid">
              <div className="field-group">
                <label htmlFor="manual-lat" className="field-label">
                  Latitude
                </label>
                <input
                  id="manual-lat"
                  className="coord-input"
                  type="number"
                  step="any"
                  value={latInput}
                  onChange={(e) => {
                    setLatInput(e.target.value);
                    setFeedback(null);
                  }}
                />
              </div>

              <div className="field-group">
                <label htmlFor="manual-lng" className="field-label">
                  Longitude
                </label>
                <input
                  id="manual-lng"
                  className="coord-input"
                  type="number"
                  step="any"
                  value={lngInput}
                  onChange={(e) => {
                    setLngInput(e.target.value);
                    setFeedback(null);
                  }}
                />
              </div>
            </div>

            {coordError ? (
              <p className="form-error" role="alert">
                {coordError}
              </p>
            ) : null}

            {feedback?.section === 'location' ? (
              <p className="form-status" role="status">
                {feedback.message}
              </p>
            ) : null}

            <div className="action-row">
              <button type="submit" className="btn btn--secondary">
                Apply Coordinates
              </button>
              <button
                type="button"
                className="btn btn--quiet"
                onClick={() => {
                  setLatInput('');
                  setLngInput('');
                  setCoordError(null);
                  setFeedback({ section: 'location', message: 'Switched to live GPS' });
                  onUseLiveGps();
                }}
              >
                Use Live GPS
              </button>
            </div>
          </form>
        </section>

        <section className="settings-section" aria-labelledby="proxy-heading">
          <h3 id="proxy-heading" className="section-heading">
            Live showtime proxy
          </h3>
          <p className="section-note">
            Optional JSON endpoint returning real showtimes for nearby cinemas.
          </p>

          <form className="field-stack" onSubmit={handleProxySubmit}>
            <div className="field-group">
              <label htmlFor="proxy-url" className="field-label">
                Showtime Proxy URL
              </label>
              <input
                id="proxy-url"
                className="text-input"
                type="url"
                placeholder="https://example.com/showtimes"
                value={proxyUrl}
                onChange={(e) => {
                  setProxyUrl(e.target.value);
                  setFeedback(null);
                }}
              />
            </div>

            <div className="field-group">
              <label htmlFor="proxy-token" className="field-label">
                Bearer Token
              </label>
              <input
                id="proxy-token"
                className="text-input"
                type="password"
                placeholder="Optional"
                value={bearerToken}
                onChange={(e) => {
                  setBearerToken(e.target.value);
                  setFeedback(null);
                }}
              />
            </div>

            {feedback?.section === 'proxy' ? (
              <p className="form-status" role="status">
                {feedback.message}
              </p>
            ) : null}

            <div className="action-row">
              <button type="submit" className="btn btn--secondary">
                Save Proxy
              </button>
              <button
                type="button"
                className="btn btn--quiet"
                onClick={() => {
                  setProxyUrl('');
                  setBearerToken('');
                  setFeedback({ section: 'proxy', message: 'Proxy settings cleared' });
                  onSaveProxyConfig(undefined);
                }}
              >
                Clear Proxy
              </button>
            </div>
          </form>
        </section>

        <section className="settings-section" aria-label="About the developer">
          <h3 className="section-heading">About the developer</h3>
          <p className="section-note">
            Satya K is a Lead Engineer and Technical Architect building open-source AI and web tools.
          </p>
          <div className="action-row">
            <a
              className="action-link btn--secondary"
              href="https://srisatyalokesh.is-a.dev"
              target="_blank"
              rel="noopener noreferrer"
            >
              Portfolio
            </a>
            <a
              className="action-link btn--quiet"
              href="https://github.com/SriSatyaLokesh"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
