import React, { useEffect, useRef, useState } from 'react';

export default function AppInteractionShell({ children }: { children: React.ReactNode }) {
  const startY = useRef<number | null>(null);
  const scrollTarget = useRef<HTMLElement | null>(null);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [networkBusy, setNetworkBusy] = useState(false);
  const [showProgress, setShowProgress] = useState(false);

  useEffect(() => {
    const originalFetch = window.fetch;
    let activeRequests = 0;
    let showTimer: number | undefined;
    window.fetch = ((...args: Parameters<typeof fetch>) => {
      activeRequests += 1;
      if (activeRequests === 1) {
        showTimer = window.setTimeout(() => setNetworkBusy(true), 220);
      }
      return originalFetch(...args).finally(() => {
        activeRequests = Math.max(0, activeRequests - 1);
        if (activeRequests === 0) {
          if (showTimer) window.clearTimeout(showTimer);
          setNetworkBusy(false);
        }
      });
    }) as typeof window.fetch;
    return () => {
      if (showTimer) window.clearTimeout(showTimer);
      if (window.fetch !== originalFetch) window.fetch = originalFetch;
    };
  }, []);

  useEffect(() => {
    if (!networkBusy) { setShowProgress(false); return; }
    const timer = window.setTimeout(() => setShowProgress(true), 120);
    return () => window.clearTimeout(timer);
  }, [networkBusy]);

  useEffect(() => {
    if (!refreshing) return;
    const timer = window.setTimeout(() => setRefreshing(false), 1800);
    return () => window.clearTimeout(timer);
  }, [refreshing]);

  const onTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('.app-scroll-refresh');
    if (!target || target.scrollTop > 2 || refreshing) return;
    startY.current = event.touches[0]?.clientY ?? null;
    scrollTarget.current = target;
  };

  const onTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (startY.current === null || !scrollTarget.current || refreshing) return;
    if (scrollTarget.current.scrollTop > 2) {
      startY.current = null;
      scrollTarget.current = null;
      setPull(0);
      return;
    }
    const delta = (event.touches[0]?.clientY ?? startY.current) - startY.current;
    setPull(Math.max(0, Math.min(88, delta * 0.58)));
  };

  const onTouchEnd = () => {
    if (startY.current === null) return;
    const shouldRefresh = pull >= 62;
    startY.current = null;
    scrollTarget.current = null;
    setPull(0);
    if (shouldRefresh && !refreshing) {
      setRefreshing(true);
      window.dispatchEvent(new CustomEvent('upec-app-pull-refresh'));
    }
  };

  const indicatorVisible = pull > 0 || refreshing;
  const indicatorY = refreshing ? 16 : Math.max(-48, -48 + pull * 1.05);

  return (
    <div className="app-interaction-shell min-h-screen" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
      {showProgress && <div className="app-network-progress" role="progressbar" aria-label="Loading page data"><span /></div>}
      <div className={'app-pull-indicator' + (indicatorVisible ? ' is-visible' : '') + (refreshing ? ' is-refreshing' : '')} role="status" aria-live="polite" style={{ transform: `translate(-50%, ${indicatorY}px)` }}>
        <span className={'app-pull-icon' + (refreshing || pull >= 62 ? ' is-spinning' : '')}>
          <span />
        </span>
        <span className="app-pull-copy">{refreshing ? 'Refreshing this page…' : pull >= 62 ? 'Release to refresh' : 'Pull down to refresh'}</span>
      </div>
      <div className="app-page-transition">{children}</div>
    </div>
  );
}
