import React, { useEffect, useRef, useState } from 'react';

/**
 * Shared interaction shell: consistent page entrance, reduced-motion support,
 * and a touch-first pull-to-refresh gesture for the whole application.
 */
export default function AppInteractionShell({ children }: { children: React.ReactNode }) {
  const startY = useRef<number | null>(null);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const onBeforeUnload = () => setRefreshing(true);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const onTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (window.scrollY <= 2 && !refreshing) startY.current = event.touches[0]?.clientY ?? null;
  };
  const onTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (startY.current === null || refreshing) return;
    const distance = Math.max(0, Math.min(92, (event.touches[0]?.clientY ?? startY.current) - startY.current));
    setPull(distance);
  };
  const onTouchEnd = () => {
    if (pull >= 68 && !refreshing) {
      setRefreshing(true);
      window.location.reload();
      return;
    }
    startY.current = null;
    setPull(0);
  };

  return (
    <div className="app-interaction-shell min-h-screen" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
      {(pull > 0 || refreshing) && (
        <div className="app-pull-indicator" role="status" aria-live="polite" style={{ transform: `translate(-50%, ${Math.min(pull, 68)}px)` }}>
          <span className={refreshing || pull >= 68 ? 'app-pull-spinner is-spinning' : 'app-pull-spinner'} />
          <span>{refreshing ? 'Refreshing…' : pull >= 68 ? 'Release to refresh' : 'Pull to refresh'}</span>
        </div>
      )}
      <div className="app-page-transition">{children}</div>
    </div>
  );
}
