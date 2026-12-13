import React, { useCallback, useEffect, useRef, useState } from 'react';

export type ToastKind = 'success' | 'error' | 'warning' | 'info';
type ToastItem = { id: number; type: ToastKind; message: string; duration: number };

let toastSequence = 0;

export function notifyPortal(type: ToastKind, message: string, duration = 5000) {
  window.dispatchEvent(new CustomEvent('pathway:toast', { detail: { type, message, duration } }));
}

const presentation: Record<ToastKind, { label: string; icon: string; accent: string; tint: string }> = {
  success: { label: 'Completed', icon: '✓', accent: '#16865B', tint: '#EAF8F1' },
  error: { label: 'Something went wrong', icon: '!', accent: '#C62839', tint: '#FCEDEF' },
  warning: { label: 'Attention', icon: '!', accent: '#B7791F', tint: '#FFF6E5' },
  info: { label: 'Information', icon: 'i', accent: '#315E9E', tint: '#EDF3FC' },
};

export default function PortalToasts() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setItems(current => current.filter(item => item.id !== id));
  }, []);

  const push = useCallback((kind: string, message: string, duration?: number) => {
    const text = message.trim();
    if (!text) return;
    const type: ToastKind = (['success', 'error', 'warning', 'info'].includes(kind) ? kind : 'info') as ToastKind;
    const ms = Math.max(2200, Math.min(12000, Number(duration) || 5000));
    const id = ++toastSequence;
    const next: ToastItem = { id, type, message: text, duration: ms };
    setItems(current => [...current.slice(-2), next]);
    timers.current.set(id, setTimeout(() => dismiss(id), ms));
  }, [dismiss]);

  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string; kind?: string; message?: string; duration?: number }>).detail || {};
      push(detail.type || detail.kind || 'info', String(detail.message || ''), detail.duration);
    };
    window.addEventListener('pathway:toast', onToast);
    window.addEventListener('upec-admin-toast', onToast);
    window.addEventListener('upec-toast', onToast);
    window.addEventListener('upec-portal-toast', onToast);
    return () => {
      window.removeEventListener('pathway:toast', onToast);
      window.removeEventListener('upec-admin-toast', onToast);
      window.removeEventListener('upec-toast', onToast);
      window.removeEventListener('upec-portal-toast', onToast);
      timers.current.forEach(timer => clearTimeout(timer));
      timers.current.clear();
    };
  }, [push]);

  return (
    <div className="pointer-events-none fixed right-3 top-3 z-[12000] flex w-[calc(100vw-1.5rem)] max-w-[390px] flex-col gap-3 sm:right-6 sm:top-6" aria-label="Notifications">
      {items.map(item => {
        const style = presentation[item.type];
        return (
          <section
            key={item.id}
            role={item.type === 'error' ? 'alert' : 'status'}
            aria-live={item.type === 'error' ? 'assertive' : 'polite'}
            className="pointer-events-auto relative isolate overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_18px_55px_rgba(8,22,59,.18)]"
            style={{ animation: 'pathway-toast-enter 360ms cubic-bezier(.2,.8,.2,1) both' }}
          >
            <div className="flex items-start gap-3.5 p-4">
              <span
                className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl text-base font-black"
                style={{ color: style.accent, backgroundColor: style.tint }}
                aria-hidden="true"
              >
                {style.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-extrabold uppercase tracking-[.13em]" style={{ color: style.accent }}>{style.label}</p>
                <p className="mt-1 break-words text-[13px] font-medium leading-5 text-[#26324D]">{item.message}</p>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(item.id)}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-lg leading-none text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D5A75B]"
              >
                ×
              </button>
            </div>
            <div className="h-[3px] w-full bg-slate-100">
              <div
                className="h-full origin-left"
                style={{ width: '100%', backgroundColor: style.accent, animation: `pathway-toast-progress ${item.duration}ms linear forwards` }}
              />
            </div>
          </section>
        );
      })}
      <style>{`
        @keyframes pathway-toast-enter {
          from { opacity: 0; transform: translate3d(24px,-8px,0) scale(.98); }
          to { opacity: 1; transform: translate3d(0,0,0) scale(1); }
        }
        @keyframes pathway-toast-progress { from { transform: scaleX(1); } to { transform: scaleX(0); } }
        @media (prefers-reduced-motion: reduce) {
          [aria-label="Notifications"] section { animation: none !important; }
          [aria-label="Notifications"] section > div:last-child > div { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
