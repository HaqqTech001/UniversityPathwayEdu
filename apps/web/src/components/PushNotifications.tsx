import { useEffect, useState } from 'react';
import { Bell, BellOff, CheckCircle2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { enableBrowserPush, isBrowserPushConfigured, syncBrowserPushSubscription } from '../lib/onesignal';

const DISMISSED_KEY = 'upec_push_prompt_dismissed';

export default function PushNotifications() {
  const { currentUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');

  useEffect(() => {
    if (!currentUser?.id || !isBrowserPushConfigured()) {
      setOpen(false);
      return;
    }

    let active = true;
    const sync = () => {
      const supported = typeof window !== 'undefined' && 'Notification' in window;
      const nextPermission = supported ? window.Notification.permission : 'unsupported';
      if (!active) return;
      setPermission(nextPermission);
      if (nextPermission === 'granted') {
        setMessage('Notifications are allowed on this browser. We are checking this device subscription.');
        setOpen(false);
        void syncBrowserPushSubscription(currentUser.id).then(result => {
          if (active) setEnabled(result.enabled);
        }).catch(error => {
          if (active) setMessage(error instanceof Error ? error.message : 'We could not restore this device subscription.');
        });
      } else if (nextPermission === 'denied') {
        setMessage('Notifications are blocked in your browser. Open your browser site settings and change Notifications to Allow.');
        setOpen(true);
      } else if (nextPermission === 'default' && window.location.pathname.startsWith('/student/portal')) {
        setOpen(sessionStorage.getItem(DISMISSED_KEY) !== '1');
      }
    };

    sync();
    const onReady = () => sync();
    window.addEventListener('focus', onReady);
    document.addEventListener('visibilitychange', onReady);
    window.addEventListener('upec-push-permission', onReady);
    return () => {
      active = false;
      window.removeEventListener('focus', onReady);
      document.removeEventListener('visibilitychange', onReady);
      window.removeEventListener('upec-push-permission', onReady);
    };
  }, [currentUser?.id]);

  const enable = async () => {
    if (!currentUser?.id || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await enableBrowserPush(currentUser.id);
      setEnabled(result.enabled);
      setPermission('granted');
      setOpen(false);
      sessionStorage.removeItem(DISMISSED_KEY);
      window.dispatchEvent(new CustomEvent('upec-push-permission', { detail: { enabled: result.enabled } }));
    } catch (error) {
      const text = error instanceof Error ? error.message : 'We could not enable browser notifications. Please try again.';
      setMessage(text);
      if (typeof window !== 'undefined' && 'Notification' in window) setPermission(window.Notification.permission);
    } finally {
      setBusy(false);
    }
  };

  const dismiss = () => {
    sessionStorage.setItem(DISMISSED_KEY, '1');
    setOpen(false);
  };

  if (!currentUser?.id || !isBrowserPushConfigured() || !open) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-[#08132f]/55 p-3 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="upec-push-title">
      <section className="relative w-full max-w-md overflow-hidden rounded-[1.75rem] border border-white/70 bg-white p-6 shadow-[0_28px_90px_rgba(8,19,47,.3)] sm:p-7">
        <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#111a43] via-[#c62839] to-[#d5a75b]" />
        <button type="button" onClick={dismiss} aria-label="Close notification prompt" className="absolute right-4 top-4 rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"><X size={18}/></button>
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#111a43] text-white shadow-lg shadow-[#111a43]/20">
          {permission === 'denied' ? <BellOff size={25}/> : <Bell size={25}/>}
        </div>
        <p className="mt-5 text-[11px] font-bold uppercase tracking-[.18em] text-[#c62839]">Stay connected</p>
        <h2 id="upec-push-title" className="mt-2 text-2xl font-extrabold tracking-tight text-[#111a43]">Never miss an important update</h2>
        <p className="mt-3 text-sm leading-6 text-slate-600">Get timely alerts about your application, admission decisions, classes, examinations and important payments—even when you are not viewing the portal.</p>
        {message && <p role="status" className="mt-4 rounded-xl bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-800">{message}</p>}
        {permission === 'denied' ? (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-600">Your browser has blocked notifications. Tap the site controls beside the website address, open Site settings, and set Notifications to Allow. Then return here and refresh the page.</div>
        ) : (
          <button type="button" onClick={() => void enable()} disabled={busy || enabled} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#111a43] px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-[#111a43]/15 transition hover:bg-[#202d62] disabled:cursor-wait disabled:opacity-60">
            {busy ? 'Connecting this device…' : <><Bell size={17}/> Allow notifications</>}
          </button>
        )}
        <button type="button" onClick={dismiss} className="mt-3 w-full rounded-xl px-4 py-3 text-sm font-semibold text-slate-500 transition hover:bg-slate-50">Maybe later</button>
        <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-400"><CheckCircle2 size={13}/> You can change this anytime in your browser settings.</p>
      </section>
    </div>
  );
}
