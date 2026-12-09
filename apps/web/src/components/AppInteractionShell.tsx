import React, { useEffect, useRef, useState } from 'react';

/**
 * Shared interaction shell: consistent page entrance, reduced-motion support,
 * and a touch-first pull-to-refresh gesture for the whole application.
 */
export default function AppInteractionShell({ children }: { children: React.ReactNode }) {
  const startY = useRef<number | null>(null);
  const scrollTarget = useRef<HTMLElement | null>(null);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [networkBusy, setNetworkBusy] = useState(false);

  useEffect(() => {
    const originalFetch = window.fetch;
    let activeRequests = 0;
    window.fetch = ((...args: Parameters<typeof fetch>) => {
      activeRequests += 1;
      setNetworkBusy(true);
      return originalFetch(...args).finally(() => {
        activeRequests = Math.max(0, activeRequests - 1);
        if (activeRequests === 0) setNetworkBusy(false);
      });
    }) as typeof window.fetch;
    return () => { if (window.fetch !== originalFetch) window.fetch = originalFetch; };
  }, []);

  useEffect(() => {
    const onBeforeUnload = () => setRefreshing(true);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const onTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('.app-scroll-refresh');
    if (target && target.scrollTop <= 2 && !refreshing) {
      scrollTarget.current = target;
      startY.current = event.touches[0]?.clientY ?? null;
    }
  };
  const onTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (startY.current === null || refreshing || (scrollTarget.current && scrollTarget.current.scrollTop > 2)) { setPull(0); return; }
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
    scrollTarget.current = null;
    setPull(0);
  };

  return (
    <div className="app-interaction-shell min-h-screen" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
      {networkBusy && <div className="app-network-progress" role="progressbar" aria-label="Loading" />}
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
