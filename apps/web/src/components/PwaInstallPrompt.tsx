import React, { useEffect, useState } from 'react';
import { Download, Share2, Smartphone, X } from 'lucide-react';
import { notifyPortal } from './PortalToasts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Navigator {
    standalone?: boolean;
  }
}

const INSTALLED_KEY = 'upec_pwa_installed_v1';
const DISMISSED_KEY = 'upec_pwa_install_dismissed_v1';
function readFlag(key: string): boolean { try { return localStorage.getItem(key) === '1'; } catch { return false; } }
function writeFlag(key: string, value: boolean) { try { if (value) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch {} }
const publishInstallPromptOpen = () => window.dispatchEvent(new Event('upec-install-prompt-open'));
const publishInstallPromptClosed = () => window.dispatchEvent(new Event('upec-install-prompt-closed'));
function isAppInstalled() {
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches;
  const iosStandalone = navigator.standalone === true;
  const androidAppReferrer = document.referrer.startsWith('android-app://');
  return Boolean(standalone || iosStandalone || androidAppReferrer || readFlag(INSTALLED_KEY));
}

function isAppleMobile() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export default function PwaInstallPrompt() {
  const [visible, setVisible] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let revealTimer: number | undefined;
    let initialTimer: number | undefined;
    const markInstalled = () => { writeFlag(INSTALLED_KEY, true); writeFlag(DISMISSED_KEY, false); setVisible(false); setShowInstructions(false); setDeferredPrompt(null); publishInstallPromptClosed(); };
    const displayMode = window.matchMedia('(display-mode: standalone)');
    const syncInstalledState = () => {
      if (isAppInstalled()) { markInstalled(); setReady(true); return; }
      setReady(true);
      if (readFlag(DISMISSED_KEY)) { setVisible(false); publishInstallPromptClosed(); return; }
      if (revealTimer !== undefined) window.clearTimeout(revealTimer);
      if (initialTimer !== undefined) window.clearTimeout(initialTimer);
      revealTimer = window.setTimeout(() => { if (!isAppInstalled() && !readFlag(DISMISSED_KEY)) { setVisible(true); publishInstallPromptOpen(); } }, 5500);
    };
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      if (!isAppInstalled() && !readFlag(DISMISSED_KEY)) {
        if (revealTimer !== undefined) window.clearTimeout(revealTimer);
        revealTimer = window.setTimeout(() => { setVisible(true); publishInstallPromptOpen(); }, 5500);
      }
    };
    const onInstalled = () => {
      markInstalled();
      notifyPortal('success', 'University Pathway has been installed successfully.');
    };

    initialTimer = window.setTimeout(syncInstalledState, 0);
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);
    displayMode.addEventListener?.('change', syncInstalledState);
    return () => {
      if (revealTimer !== undefined) window.clearTimeout(revealTimer);
      if (initialTimer !== undefined) window.clearTimeout(initialTimer);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      displayMode.removeEventListener?.('change', syncInstalledState);
      publishInstallPromptClosed();
    };
  }, []);

  if (!ready || !visible || isAppInstalled()) return null;

  const install = async () => {
    if (!deferredPrompt) {
      setShowInstructions(value => !value);
      return;
    }
    setBusy(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') { setVisible(false); writeFlag(INSTALLED_KEY, true); publishInstallPromptClosed(); }
      else { setVisible(false); publishInstallPromptClosed(); writeFlag(DISMISSED_KEY, true); }
      setDeferredPrompt(null);
    } catch {
      setShowInstructions(true);
    } finally {
      setBusy(false);
    }
  };

  const apple = isAppleMobile();
  return (
    <aside className="fixed bottom-4 left-3 right-3 z-[11900] mx-auto w-auto max-w-[430px] sm:bottom-6 sm:left-auto sm:right-6" aria-live="polite">
      <div className="overflow-hidden rounded-2xl border border-[#d9dfed] bg-white shadow-[0_18px_55px_rgba(8,22,59,.2)]">
        <div className="flex items-start gap-3 p-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#111A43] text-[#D5A75B]">
            <Smartphone size={21} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-extrabold text-[#111A43]">Install University Pathway</p>
            <p className="mt-1 text-xs leading-5 text-slate-600">Add the app to your device for quicker access and a full-screen experience.</p>
          </div>
          <button type="button" onClick={() => { setVisible(false); setShowInstructions(false); writeFlag(DISMISSED_KEY, true); publishInstallPromptClosed(); }} aria-label="Dismiss install notice" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X size={17} />
          </button>
        </div>
        <div className="px-4 pb-4">
          <button type="button" onClick={() => void install()} disabled={busy} className="flex min-h-[43px] w-full items-center justify-center gap-2 rounded-xl bg-[#C62839] px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#a91f30] disabled:opacity-60">
            <Download size={16} /> {busy ? 'Opening install…' : deferredPrompt ? 'Install App' : 'How to Install'}
          </button>
          {showInstructions && (
            <div className="mt-3 rounded-xl border border-[#e3e8f2] bg-[#f7f8fc] p-3 text-xs leading-5 text-[#25314d]">
              {apple ? (
                <><p className="font-bold text-[#111A43]">On iPhone or iPad</p><p className="mt-1">Open this page in Safari, tap the Share icon <Share2 size={13} className="inline align-[-2px]" />, then choose <strong>Add to Home Screen</strong> and confirm.</p></>
              ) : (
                <><p className="font-bold text-[#111A43]">Install from your browser</p><p className="mt-1">Open your browser menu (⋮) and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>. On desktop, you can also use the install icon in the address bar when it appears.</p></>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
