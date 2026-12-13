import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Application-wide loading feedback and touch-first pull-to-refresh.
 * The gesture targets the active scroll container and never hijacks media,
 * form controls, links, buttons, or nested interactive controls.
 */
export default function AppInteractionShell({ children }: { children: React.ReactNode }) {
  const startY = useRef<number | null>(null);
  const startX = useRef<number | null>(null);
  const scrollTarget = useRef<HTMLElement | null>(null);
  const pullRef = useRef(0);
  const refreshTimeout = useRef<number | undefined>(undefined);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [networkBusy, setNetworkBusy] = useState(false);
  const [processingMessage, setProcessingMessage] = useState<string | null>(null);
  const processingOperations = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const originalFetch = window.fetch;
    let activeRequests = 0;
    let showTimer: number | undefined;
    const trackedFetch: typeof window.fetch = (...args) => {
      activeRequests += 1;
      if (activeRequests === 1) {
        showTimer = window.setTimeout(() => setNetworkBusy(true), 280);
      }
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
    if (!target || target.scrollTop > 2 || refreshing) {
      resetGesture();
      return;
    }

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
      pullRef.current = 0;
      setPull(0);
      return;
    }

    const distance = Math.max(0, Math.min(92, deltaY * 0.55));
    pullRef.current = distance;
    setPull(distance);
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

  const indicatorVisible = refreshing;
  const indicatorY = refreshing ? 12 : -56;

  return (
    <div className="app-interaction-shell min-h-screen" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={resetGesture}>
      {networkBusy && <div className="app-network-progress" role="progressbar" aria-label="Loading page data"><span /></div>}
      <div className={'app-pull-indicator' + (indicatorVisible ? ' is-visible' : '') + (refreshing ? ' is-refreshing' : '')} role="status" aria-live="polite" style={{ transform: `translate(-50%, ${indicatorY}px)` }}>
        <span className={'app-pull-icon' + (refreshing || pull >= 66 ? ' is-spinning' : '')}><span /></span>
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
