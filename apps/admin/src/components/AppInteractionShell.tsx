import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export default function AppInteractionShell({ children }: { children: React.ReactNode }) {
  const startY = useRef<number | null>(null);
  const startX = useRef<number | null>(null);
  const scrollTarget = useRef<HTMLElement | null>(null);
  const pullRef = useRef(0);
  const pointerStart = useRef<{x:number;y:number}|null>(null);
  const pointerTarget = useRef<HTMLElement|null>(null);
  const refreshTimeout = useRef<number | undefined>(undefined);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [networkBusy, setNetworkBusy] = useState(false);
  const [showProgress, setShowProgress] = useState(false);
  const [processingMessage, setProcessingMessage] = useState<string | null>(null);
  const processingOperations = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const originalFetch = window.fetch;
    let activeRequests = 0;
    let showTimer: number | undefined;
    const trackedFetch: typeof window.fetch = (...args) => {
      activeRequests += 1;
      if (activeRequests === 1) showTimer = window.setTimeout(() => setNetworkBusy(true), 280);
      return originalFetch(...args).finally(() => {
        activeRequests = Math.max(0, activeRequests - 1);
        if (activeRequests === 0) {
          if (showTimer !== undefined) window.clearTimeout(showTimer);
          showTimer = undefined;
          setNetworkBusy(false);
        }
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


  // Subscribe in the layout phase so startup events emitted by child apps are not missed.
  useLayoutEffect(() => {
    const syncMessage = () => {
      const messages = Array.from(processingOperations.current.values());
      setProcessingMessage(messages.length ? messages[messages.length - 1] : null);
    };
    const start = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; message?: string }>).detail;
      const id = detail?.id || 'legacy';
      processingOperations.current.set(id, detail?.message?.trim() || 'Preparing your experience…');
      syncMessage();
    };
    const end = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string }>).detail;
      if (detail?.id) processingOperations.current.delete(detail.id);
      else processingOperations.current.delete('legacy');
      syncMessage();
    };
    window.addEventListener('upec-processing-start', start);
    window.addEventListener('upec-processing-end', end);
    return () => {
      window.removeEventListener('upec-processing-start', start);
      window.removeEventListener('upec-processing-end', end);
    };
  }, []);

  const findScrollTarget = (origin: HTMLElement, boundary: HTMLElement) => {
    let parent: HTMLElement | null = origin;
    while (parent && parent !== boundary) {
      const overflowY = window.getComputedStyle(parent).overflowY;
      if (/(auto|scroll|overlay)/.test(overflowY) && parent.scrollHeight > parent.clientHeight + 2) return parent;
      parent = parent.parentElement;
    }
    return document.scrollingElement as HTMLElement | null;
  };

  const beginRefresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    window.dispatchEvent(new CustomEvent('upec-app-pull-refresh'));
    if (refreshTimeout.current !== undefined) window.clearTimeout(refreshTimeout.current);
    refreshTimeout.current = window.setTimeout(() => {
      setRefreshing(false);
      refreshTimeout.current = undefined;
    }, 3500);
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const origin = event.target as HTMLElement;
    if (origin.closest('video,audio,button,a,input,textarea,select,[role="slider"],[role="dialog"],[aria-modal="true"],dialog,[data-no-pull-refresh],[contenteditable="true"]')) return;
    const target = findScrollTarget(origin, event.currentTarget);
    if (!target || target.scrollTop > 2 || refreshing) return;
    pointerStart.current = { x: event.clientX, y: event.clientY };
    pointerTarget.current = target;
  };
  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStart.current;
    const target = pointerTarget.current;
    pointerStart.current = null;
    pointerTarget.current = null;
    if (!start || !target || refreshing) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (dy >= 90 && Math.abs(dx) < dy * 0.65 && target.scrollTop <= 2) beginRefresh();
  };

  const resetGesture = () => {
    startY.current = null;
    startX.current = null;
    scrollTarget.current = null;
    pullRef.current = 0;
    setPull(0);
  };

  const onTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const origin = event.target as HTMLElement;
    if (origin.closest('video,audio,button,a,input,textarea,select,[role="slider"],[role="dialog"],[aria-modal="true"],dialog,[data-no-pull-refresh],[contenteditable="true"]')) {
      resetGesture();
      return;
    }
    const target = findScrollTarget(origin, event.currentTarget);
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
    beginRefresh();
  };

  const indicatorVisible = pull > 0 || refreshing;
  const indicatorY = refreshing ? 16 : Math.max(-48, -48 + pull * 1.05);
  return (
    <div className="app-interaction-shell min-h-screen" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={resetGesture} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={()=>{pointerStart.current=null;pointerTarget.current=null;}}>
      {showProgress && <div className="app-network-progress" role="progressbar" aria-label="Loading page data"><span /></div>}
      <div className={'app-pull-indicator' + (indicatorVisible ? ' is-visible' : '') + (refreshing ? ' is-refreshing' : '')} role="status" aria-live="polite" style={{ transform: `translate(-50%, ${indicatorY}px)` }}>
        <span className={'app-pull-icon' + (refreshing || pull >= 66 ? ' is-spinning' : '')}><span /></span>
        <span className="app-pull-copy">{refreshing ? 'Refreshing this page…' : pull >= 66 ? 'Release to refresh' : 'Pull down to refresh'}</span>
      </div>
      <div className="app-page-transition">{children}</div>
      {processingMessage && (
        <div className="upec-processing-overlay" role="status" aria-live="polite" aria-label={processingMessage}>
          <div className="upec-processing-panel">
            <div className="upec-processing-orbit" aria-hidden="true">
              <span className="upec-processing-orbit__ring upec-processing-orbit__ring--outer" />
              <span className="upec-processing-orbit__ring upec-processing-orbit__ring--middle" />
              <span className="upec-processing-orbit__ring upec-processing-orbit__ring--inner" />
              <span className="upec-processing-orbit__core"><i /><i /><i /></span>
            </div>
            <p className="upec-processing-eyebrow">UNIVERSITY PATHWAY</p>
            <p className="upec-processing-message">{processingMessage}</p>
            <div className="upec-processing-track" aria-hidden="true"><span /></div>
            <p className="upec-processing-note">Please wait while we get everything ready</p>
          </div>
        </div>
      )}
    </div>
  );
}
