import React, { useEffect, useRef, useState } from 'react';

/**
 * Shared loading feedback and touch-first pull-to-refresh.
 * Media controls and interactive UI are deliberately excluded from the gesture.
 */
export default function AppInteractionShell({ children }: { children: React.ReactNode }) {
  const startY = useRef<number | null>(null);
  const startX = useRef<number | null>(null);
  const scrollTarget = useRef<HTMLElement | null>(null);
  const pullRef = useRef(0);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [networkBusy, setNetworkBusy] = useState(false);
  const [contentVersion, setContentVersion] = useState(0);

  useEffect(() => {
    const originalFetch = window.fetch;
    let activeRequests = 0;
    let showTimer: number | undefined;
    window.fetch = ((...args: Parameters<typeof fetch>) => {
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
    }) as typeof window.fetch;
    return () => {
      if (showTimer !== undefined) window.clearTimeout(showTimer);
      if (window.fetch !== originalFetch) window.fetch = originalFetch;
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
    // Never hijack taps, scrubs, seeks, or native controls in media players.
    if (origin.closest('video,audio,button,a,input,textarea,select,[role="slider"],[data-no-pull-refresh]')) {
      resetGesture();
      return;
    }
    let nestedScroller = origin.closest<HTMLElement>('.app-scroll-refresh');
    if (!nestedScroller) {
      let parent = origin.parentElement;
      while (parent && parent !== event.currentTarget) {
        const overflowY = window.getComputedStyle(parent).overflowY;
        if (/(auto|scroll|overlay)/.test(overflowY) && parent.scrollHeight > parent.clientHeight + 2) {
          nestedScroller = parent;
          break;
        }
        parent = parent.parentElement;
      }
    }
    const target = nestedScroller || (document.scrollingElement as HTMLElement | null);
    if (!target || target.scrollTop > 2 || refreshing) {
      resetGesture();
      return;
    }
    scrollTarget.current = target;
    startY.current = event.touches[0]?.clientY ?? null;
    startX.current = event.touches[0]?.clientX ?? null;
  };

  const onTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (startY.current === null || startX.current === null || refreshing) return;
    const touch = event.touches[0];
    if (!touch) return;
    const deltaY = touch.clientY - startY.current;
    const deltaX = touch.clientX - startX.current;
    if (deltaY <= 0 || Math.abs(deltaX) > deltaY * 0.75 || (scrollTarget.current && scrollTarget.current.scrollTop > 2)) {
      pullRef.current = 0;
      setPull(0);
      return;
    }
    const distance = Math.max(0, Math.min(88, deltaY * 0.55));
    pullRef.current = distance;
    setPull(distance);
  };

  const onTouchEnd = () => {
    if (pullRef.current >= 66 && !refreshing) {
      setRefreshing(true);
      resetGesture();
      // Re-mount the active route to refresh its data without a hard browser reload.
      setContentVersion(version => version + 1);
      window.setTimeout(() => setRefreshing(false), 850);
      return;
    }
    resetGesture();
  };

  return (
    <div className="app-interaction-shell min-h-screen" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={resetGesture}>
      {networkBusy && <div className="app-network-progress" role="progressbar" aria-label="Loading" />}
      {(pull > 0 || refreshing) && (
        <div className="app-pull-indicator" role="status" aria-live="polite" style={{ transform: `translate(-50%, ${Math.min(pull, 66)}px)` }}>
          <span className={refreshing || pull >= 66 ? 'app-pull-spinner is-spinning' : 'app-pull-spinner'} />
          <span>{refreshing ? 'Refreshing…' : pull >= 66 ? 'Release to refresh' : 'Pull to refresh'}</span>
        </div>
      )}
      <div key={contentVersion} className="app-page-transition">{children}</div>
    </div>
  );
}
