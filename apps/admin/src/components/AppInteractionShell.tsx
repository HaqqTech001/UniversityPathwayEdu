import React, { useEffect, useRef, useState } from 'react';

export default function AppInteractionShell({ children }: { children: React.ReactNode }) {
  const startY = useRef<number | null>(null);
  const startX = useRef<number | null>(null);
  const scrollTarget = useRef<HTMLElement | null>(null);
  const pullRef = useRef(0);
  const refreshTimeout = useRef<number | undefined>(undefined);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [networkBusy, setNetworkBusy] = useState(false);
  const [showProgress, setShowProgress] = useState(false);

  useEffect(() => {
    const originalFetch = window.fetch;
    let activeRequests = 0;
    let showTimer: number | undefined;
    const trackedFetch: typeof window.fetch = (...args) => {
      activeRequests += 1;
      if (activeRequests === 1) showTimer = window.setTimeout(() => setNetworkBusy(true), 280);
      return originalFetch(...args).then(response => {
        const requestUrl = typeof args[0] === 'string' ? args[0] : args[0] instanceof URL ? args[0].toString() : args[0].url;
        if (response.status === 401 && requestUrl.includes('/api/staff/') && !requestUrl.includes('/api/staff/auth/login')) {
          window.dispatchEvent(new Event('upec-admin-session-expired'));
        }
        activeRequests = Math.max(0, activeRequests - 1);
        if (activeRequests === 0) {
          if (showTimer !== undefined) window.clearTimeout(showTimer);
          showTimer = undefined;
            setNetworkBusy(false);
        }
        return response;
      });
    };
    window.fetch = trackedFetch;
    return () => {
      if (showTimer !== undefined) window.clearTimeout(showTimer);
      if (window.fetch === trackedFetch) window.fetch = originalFetch;
      if (refreshTimeout.current !== undefined) window.clearTimeout(refreshTimeout.current);
    };
  }, []);

  useEffect(() => {
    if (!networkBusy) { setShowProgress(false); return; }
    const timer = window.setTimeout(() => setShowProgress(true), 140);
    return () => window.clearTimeout(timer);
  }, [networkBusy]);

  const resetGesture = () => {
    startY.current = null;
    startX.current = null;
    scrollTarget.current = null;
    pullRef.current = 0;
    setPull(0);
  };

  const onTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const origin = event.target as HTMLElement;
    if (origin.closest('video,audio,button,a,input,textarea,select,[role="slider"],[data-no-pull-refresh],[contenteditable="true"]')) {
      resetGesture();
      return;
    }
    let target: HTMLElement | null = null;
    let parent: HTMLElement | null = origin;
    while (parent && parent !== event.currentTarget) {
      const overflowY = window.getComputedStyle(parent).overflowY;
      if (/(auto|scroll|overlay)/.test(overflowY) && parent.scrollHeight > parent.clientHeight + 2) {
        target = parent;
        break;
      }
      parent = parent.parentElement;
    }
    target = target || (document.scrollingElement as HTMLElement | null);
    if (!target || target.scrollTop > 2 || refreshing) { resetGesture(); return; }
    scrollTarget.current = target;
    startY.current = event.touches[0]?.clientY ?? null;
    startX.current = event.touches[0]?.clientX ?? null;
  };

  const onTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (startY.current === null || startX.current === null || !scrollTarget.current || refreshing) return;
    const touch = event.touches[0];
    if (!touch) return;
    const deltaY = touch.clientY - startY.current;
    const deltaX = touch.clientX - startX.current;
    if (deltaY <= 0 || Math.abs(deltaX) > deltaY * 0.75 || scrollTarget.current.scrollTop > 2) {
      pullRef.current = 0; setPull(0); return;
    }
    const distance = Math.max(0, Math.min(92, deltaY * 0.55));
    pullRef.current = distance; setPull(distance);
  };

  const onTouchEnd = () => {
    const shouldRefresh = pullRef.current >= 66 && !refreshing;
    resetGesture();
    if (!shouldRefresh) return;
    setRefreshing(true);
    window.dispatchEvent(new CustomEvent('upec-app-pull-refresh'));
    if (refreshTimeout.current !== undefined) window.clearTimeout(refreshTimeout.current);
    refreshTimeout.current = window.setTimeout(() => {
      setRefreshing(false);
      refreshTimeout.current = undefined;
    }, 1800);
  };

  const indicatorVisible = pull > 0 || refreshing;
  const indicatorY = refreshing ? 16 : Math.max(-48, -48 + pull * 1.05);
  return (
    <div className="app-interaction-shell min-h-screen" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={resetGesture}>
      {showProgress && <div className="app-network-progress" role="progressbar" aria-label="Loading page data"><span /></div>}
      <div className={'app-pull-indicator' + (indicatorVisible ? ' is-visible' : '') + (refreshing ? ' is-refreshing' : '')} role="status" aria-live="polite" style={{ transform: `translate(-50%, ${indicatorY}px)` }}>
        <span className={'app-pull-icon' + (refreshing || pull >= 66 ? ' is-spinning' : '')}><span /></span>
        <span className="app-pull-copy">{refreshing ? 'Refreshing this page…' : pull >= 66 ? 'Release to refresh' : 'Pull down to refresh'}</span>
      </div>
      <div className="app-page-transition">{children}</div>
    </div>
  );
}
