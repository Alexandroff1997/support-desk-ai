'use client';

import { createContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';

type SnowContextValue = {
  enabled: boolean;
  toggle: () => void;
};

export const SnowContext = createContext<SnowContextValue | null>(null);

const flakes = Array.from({ length: 36 }, (_, index) => {
  const position = (index * 47 + 11) % 100;
  const top = (index * 29 + 17) % 100;
  const size = 9 + ((index * 13) % 9);
  const duration = 12 + ((index * 7) % 13);
  const delay = -((index * 11) % duration);
  const drift = ((index * 19) % 81) - 40;

  return { index, position, top, size, duration, delay, drift };
});

export function SnowProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const updateVisibility = () => setVisible(!document.hidden);
    updateVisibility();
    document.addEventListener('visibilitychange', updateVisibility);
    return () => document.removeEventListener('visibilitychange', updateVisibility);
  }, []);

  const value = useMemo(() => ({
    enabled,
    toggle: () => setEnabled((current) => !current),
  }), [enabled]);

  return (
    <SnowContext.Provider value={value}>
      {children}
      <div
        className="snow-layer"
        aria-hidden="true"
        hidden={!enabled}
        data-paused={!visible}
      >
        {flakes.map((flake) => (
          <span
            className="snowflake"
            key={flake.index}
            style={{
              '--snow-left': `${flake.position}%`,
              '--snow-top': `${flake.top}%`,
              '--snow-size': `${flake.size}px`,
              '--snow-duration': `${flake.duration}s`,
              '--snow-delay': `${flake.delay}s`,
              '--snow-drift': `${flake.drift}px`,
            } as CSSProperties}
          >
            ❄
          </span>
        ))}
      </div>
    </SnowContext.Provider>
  );
}
