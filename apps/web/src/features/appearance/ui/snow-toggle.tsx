'use client';

import { useContext } from 'react';
import { SnowContext } from './snow-provider';

export function SnowToggle() {
  const snow = useContext(SnowContext);

  if (!snow) {
    throw new Error('SnowToggle must be rendered inside SnowProvider');
  }

  const { enabled, toggle } = snow;

  return (
    <button
      className="appearance-button snow-toggle"
      type="button"
      aria-label="Снег"
      aria-pressed={enabled}
      title={enabled ? 'Выключить снег' : 'Включить снег'}
      onClick={toggle}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d="M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M8.5 4l3.5 2 3.5-2M8.5 20l3.5-2 3.5 2M3 11l.5-4 3.5-1M17 18l3.5-1 .5-4M3 13l.5 4 3.5 1M17 6l3.5 1 .5 4" />
      </svg>
    </button>
  );
}
