import { buildMapsUrls } from '../lib/geo';
import { buildVerifyShowtimesUrl } from '../lib/showtimes';
import type { RankedTarget, VenueMode } from '../lib/types';

interface TargetCardProps {
  target: RankedTarget;
  mode: VenueMode;
  candidateIndex: number;
  totalCandidates: number;
  searchRadiusMeters: number;
  isFetching: boolean;
  nowMs: number;
  onNextNearest: () => void;
  onResetToFirst: () => void;
  onSearchWider: () => void;
}

function formatLocalTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

/** Destination detail panel with live status, cinema showtime details, queue skipping, and map handoff. */
export function TargetCard({
  target,
  mode,
  candidateIndex,
  totalCandidates,
  searchRadiusMeters,
  isFetching,
  nowMs,
  onNextNearest,
  onResetToFirst,
  onSearchWider,
}: TargetCardProps) {
  const { googleMapsUrl, appleMapsUrl } = buildMapsUrls(target.venue.coords, target.venue.name);
  const canSearchWider =
    mode !== 'cinema' && target.openStatus === 'unconfirmed' && searchRadiusMeters < 15000;

  let statusLabel = 'Hours unconfirmed';
  let statusTone = 'status-pill status-pill--unconfirmed';

  if (mode === 'cinema' && target.nextScreening) {
    const minsUntil = Math.max(
      0,
      Math.round((target.nextScreening.startTime.getTime() - nowMs) / 60_000),
    );
    statusLabel = `Next show in ${minsUntil}m`;
    statusTone = 'status-pill status-pill--open';
  } else if (target.openStatus === 'verified_open') {
    statusLabel = target.closesAt ? `Open until ${formatLocalTime(target.closesAt)}` : 'Open now';
    statusTone = 'status-pill status-pill--open';
  }

  return (
    <article className="target-panel" aria-label="Locked destination">
      <div className="target-header">
        <h2 className="target-name">{target.venue.name}</h2>
        <span className="target-rank">
          #{candidateIndex + 1} of {totalCandidates}
        </span>
      </div>

      {target.venue.address ? <p className="target-address">{target.venue.address}</p> : null}

      <div className="target-status-row">
        <span className={statusTone} role="status">
          {statusLabel}
        </span>
        {isFetching ? (
          <span className="refresh-indicator" aria-live="polite">
            Refreshing…
          </span>
        ) : null}
      </div>

      {mode === 'cinema' && target.nextScreening ? (
        <div className="screening-band">
          <p className="screening-title">{target.nextScreening.title}</p>
          <div className="screening-facts">
            <span className="screening-chip">{target.nextScreening.format}</span>
            <span className="screening-time">{formatLocalTime(target.nextScreening.startTime)}</span>
            <span className="screening-runtime">{target.nextScreening.runtimeMinutes} min</span>
            <span className="screening-source">
              {target.showtimeSource === 'live' ? 'Live showtimes' : 'Demo schedule (no live feed)'}
            </span>
          </div>
          <p className="screening-buffer">
            Includes {target.travelBufferMinutes ?? target.walkMinutes} min walk and arrival buffer
          </p>
        </div>
      ) : null}

      <div className="target-actions">
        <div className="action-row">
          <button
            type="button"
            className="btn btn--secondary"
            disabled={totalCandidates <= 1}
            onClick={onNextNearest}
          >
            Next Nearest
          </button>

          {candidateIndex > 0 ? (
            <button type="button" className="btn btn--quiet" onClick={onResetToFirst}>
              Back to #1
            </button>
          ) : null}

          {canSearchWider ? (
            <button
              type="button"
              className="btn btn--secondary"
              disabled={isFetching}
              onClick={onSearchWider}
            >
              {isFetching ? 'Searching wider…' : 'Search wider'}
            </button>
          ) : null}
        </div>

        <div className="action-row">
          {mode === 'cinema' ? (
            <a
              className="action-link btn--secondary"
              href={buildVerifyShowtimesUrl(target.venue)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Verify Showtimes
            </a>
          ) : null}

          <a
            className="action-link btn--primary"
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open in Google Maps
          </a>

          <a
            className="action-link btn--secondary"
            href={appleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Apple Maps
          </a>
        </div>
      </div>
    </article>
  );
}
