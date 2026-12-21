import React, { useEffect, useState } from 'react';
import { Cookie, Settings2, ShieldCheck, X } from 'lucide-react';

type Consent = { necessary: true; functional: boolean; analytics: boolean; marketing: boolean; savedAt: string; version: 1 };
const STORAGE_KEY = 'upec_cookie_consent_v1';
const CONSENT_COOKIE = 'upec_cookie_consent_v1';
function readStoredConsent(): string | null {
  try { const value = localStorage.getItem(STORAGE_KEY); if (value) return value; } catch {}
  try { const match = document.cookie.split('; ').find(item => item.startsWith(CONSENT_COOKIE + '=')); return match ? decodeURIComponent(match.slice(CONSENT_COOKIE.length + 1)) : null; } catch { return null; }
}
const defaults = (): Consent => ({ necessary: true, functional: false, analytics: false, marketing: false, savedAt: '', version: 1 });

function readConsent(): Consent | null {
  try {
    const raw = readStoredConsent();
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Consent>;
    if (value.version !== 1 || typeof value.necessary !== 'boolean') return null;
    return { ...defaults(), ...value, necessary: true };
  } catch { return null; }
}

export default function CookieConsent() {
  const [consent, setConsent] = useState<Consent | null>(() => typeof window === 'undefined' ? null : readConsent());
  const [open, setOpen] = useState(false);
  const [showBanner, setShowBanner] = useState(false);
  const installPromptOpen = React.useRef(false);
  const [draft, setDraft] = useState<Consent>(defaults());

  useEffect(() => {
    if (consent) return;
    let timer: number | undefined;
    const reveal = () => { if (!installPromptOpen.current) setShowBanner(true); };
    const onInstallOpen = () => { installPromptOpen.current = true; };
    const onInstallClosed = () => { installPromptOpen.current = false; if (!readConsent()) reveal(); };
    timer = window.setTimeout(reveal, 6500);
    window.addEventListener('upec-install-prompt-open', onInstallOpen);
    window.addEventListener('upec-install-prompt-closed', onInstallClosed);
    return () => { if (timer !== undefined) window.clearTimeout(timer); window.removeEventListener('upec-install-prompt-open', onInstallOpen); window.removeEventListener('upec-install-prompt-closed', onInstallClosed); };
  }, [consent]);

  useEffect(() => {
    const manage = () => { setDraft(readConsent() || defaults()); setOpen(true); };
    window.addEventListener('upec-open-cookie-settings', manage);
    return () => window.removeEventListener('upec-open-cookie-settings', manage);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey); };
  }, [open]);

  const save = (next: Consent) => {
    const value = { ...next, necessary: true as const, savedAt: new Date().toISOString(), version: 1 as const };
    const serialized = JSON.stringify(value);
    try { localStorage.setItem(STORAGE_KEY, serialized); } catch {}
    try { document.cookie = `${CONSENT_COOKIE}=${encodeURIComponent(serialized)}; Path=/; Max-Age=31536000; SameSite=Lax${window.location.protocol === 'https:' ? '; Secure' : ''}`; } catch {}
    setConsent(value);
    setDraft(value);
    setOpen(false);
  };
  const acceptAll = () => save({ ...defaults(), functional: true, analytics: true, marketing: true });
  const rejectOptional = () => save(defaults());
  const openSettings = () => { setDraft(consent || defaults()); setOpen(true); };

  return <>
    {showBanner && !consent && !open && <div role="region" aria-label="Cookie consent" className="fixed inset-x-3 bottom-3 z-[90] mx-auto max-w-5xl rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_18px_60px_rgba(8,22,59,.22)] sm:inset-x-6 sm:bottom-6 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f8edf0] text-[#c62839]"><Cookie size={20}/></span><div className="min-w-0"><h2 className="text-sm font-extrabold text-[#111A43]">Your privacy matters</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-slate-600">We use essential storage to keep this website secure and working. With your permission, optional cookies can help improve features, understand site usage and support relevant communications. You can customise your choices at any time.</p></div></div>
        <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end"><button type="button" onClick={rejectOptional} className="min-h-10 rounded-xl border border-slate-200 px-3.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50">Reject optional</button><button type="button" onClick={openSettings} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#111A43] px-3.5 text-xs font-bold text-[#111A43] transition hover:bg-slate-50"><Settings2 size={14}/> Manage</button><button type="button" onClick={acceptAll} className="min-h-10 rounded-xl bg-[#c62839] px-4 text-xs font-extrabold text-white transition hover:bg-[#a91f30]">Accept all</button></div>
      </div>
    </div>}

    {open && <div className="fixed inset-0 z-[100] flex items-end justify-center bg-[#07132f]/65 p-0 backdrop-blur-sm sm:items-center sm:p-5" onMouseDown={event=>{if(event.target===event.currentTarget)setOpen(false);}}>
      <section role="dialog" aria-modal="true" aria-labelledby="cookie-settings-title" className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-7"><div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f8edf0] text-[#c62839]"><ShieldCheck size={20}/></span><div><p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#c62839]">Privacy preferences</p><h2 id="cookie-settings-title" className="mt-1 text-xl font-extrabold text-[#111A43]">Manage cookie settings</h2><p className="mt-1 text-xs leading-5 text-slate-500">Choose which optional categories you want to allow. You can change these choices later.</p></div></div><button type="button" onClick={()=>setOpen(false)} aria-label="Close cookie settings" className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-[#111A43]"><X size={19}/></button></header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-5 sm:px-7">
          <article className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-extrabold text-[#111A43]">Strictly necessary storage</h3><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-extrabold text-emerald-700">Always active</span></div><p className="mt-2 text-xs leading-5 text-slate-600">Required for core website functions such as security, session continuity, remembering your privacy choice and protecting forms. The site cannot provide requested services reliably without this category. These items cannot be switched off here.</p></article>
          <Preference title="Functional cookies" description="Remember choices that make the website more convenient, such as display preferences or information you have entered. Turning these off may mean some convenience features do not persist between visits." checked={draft.functional} onChange={value=>setDraft(current=>({...current,functional:value}))}/>
          <Preference title="Analytics cookies" description="Help us understand aggregated website use, such as which pages are visited and whether visitors encounter errors. This can guide improvements. They should not be set unless you allow this category." checked={draft.analytics} onChange={value=>setDraft(current=>({...current,analytics:value}))}/>
          <Preference title="Marketing and communication cookies" description="Allow tools used to measure campaigns or tailor promotional content and communications. These are optional and should remain off unless you actively opt in." checked={draft.marketing} onChange={value=>setDraft(current=>({...current,marketing:value}))}/>
          <p className="rounded-xl bg-[#f7f8fc] p-3 text-[11px] leading-5 text-slate-500">Your selection is stored on this device. Rejecting optional categories does not block essential website features. Optional tracking technologies must only be activated by the site when the corresponding permission has been granted.</p>
        </div>
        <footer className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-white px-5 py-4 sm:flex-row sm:justify-between sm:px-7"><button type="button" onClick={rejectOptional} className="min-h-11 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50">Reject optional</button><div className="flex flex-col gap-2 sm:flex-row"><button type="button" onClick={()=>save(draft)} className="min-h-11 rounded-xl border border-[#111A43] px-4 text-xs font-bold text-[#111A43] hover:bg-slate-50">Save my choices</button><button type="button" onClick={acceptAll} className="min-h-11 rounded-xl bg-[#c62839] px-5 text-xs font-extrabold text-white hover:bg-[#a91f30]">Accept all</button></div></footer>
      </section>
    </div>}
  </>;
}

function Preference({title,description,checked,onChange}:{title:string;description:string;checked:boolean;onChange:(value:boolean)=>void}) {
  return <article className="rounded-2xl border border-slate-200 p-4"><div className="flex items-center justify-between gap-4"><h3 className="text-sm font-extrabold text-[#111A43]">{title}</h3><button type="button" role="switch" aria-checked={checked} onClick={()=>onChange(!checked)} className={'relative h-6 w-11 shrink-0 rounded-full transition '+(checked?'bg-[#c62839]':'bg-slate-300')}><span className={'absolute top-1 h-4 w-4 rounded-full bg-white shadow transition '+(checked?'left-6':'left-1')}/></button></div><p className="mt-2 pr-2 text-xs leading-5 text-slate-600">{description}</p><p className="mt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">{checked?'Allowed':'Not allowed'}</p></article>;
}
