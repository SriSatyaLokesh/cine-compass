import { useState } from 'react';
import type { VenueMode } from '../lib/types';

interface ModeSelectorProps {
  mode: VenueMode;
  onChange: (mode: VenueMode) => void;
}

const SECONDARY_MODES: readonly { id: Exclude<VenueMode, 'cinema'>; label: string }[] = [
  { id: 'bar', label: 'Bar' },
  { id: 'liquor', label: 'Liquor Store' },
];

function ModeIcon({ mode }: { mode: VenueMode }) {
  if (mode === 'cinema') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="1.5" y="3" width="13" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
        <path
          d="M5 3v10M11 3v10M1.5 6.5h3.5M11 6.5h3.5M1.5 9.5h3.5M11 9.5h3.5"
          stroke="currentColor"
          strokeWidth="1.2"
        />
      </svg>
    );
  }
  if (mode === 'bar') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M3 3h10L8 8.5V13.5M5.5 13.5h5"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M6.5 2h3v2.2l1.8 2V13.5a.8.8 0 0 1-.8.8h-5a.8.8 0 0 1-.8-.8V6.2l1.8-2V2Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Primary Cinema mode selector with progressive disclosure for Bar and Liquor Store. */
export function ModeSelector({ mode, onChange }: ModeSelectorProps) {
  const [extrasOpen, setExtrasOpen] = useState(false);
  const isExpanded = extrasOpen || mode !== 'cinema';

  const handleSelectCinema = () => {
    setExtrasOpen(false);
    onChange('cinema');
  };

  return (
    <div className="mode-stack" role="group" aria-label="Venue category">
      <div className="mode-primary-row">
        <button
          type="button"
          className="mode-btn mode-btn--primary"
          aria-pressed={mode === 'cinema'}
          onClick={handleSelectCinema}
        >
          <ModeIcon mode="cinema" />
          <span>Cinema</span>
        </button>

        <button
          type="button"
          className="mode-disclosure-btn"
          aria-expanded={isExpanded}
          onClick={() => setExtrasOpen((prev) => !prev)}
        >
          <span>Looking for something else?</span>
        </button>
      </div>

      {isExpanded ? (
        <div className="mode-secondary-row">
          {SECONDARY_MODES.map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className="mode-btn"
                aria-pressed={active}
                onClick={() => onChange(item.id)}
              >
                <ModeIcon mode={item.id} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
