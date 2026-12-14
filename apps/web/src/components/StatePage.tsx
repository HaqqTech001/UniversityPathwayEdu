import { Home, RefreshCw, WifiOff, ServerCrash, FileQuestion, ShieldAlert } from 'lucide-react';

type Props = {
  kind: '404' | 'network' | 'server' | '401' | '403' | '429';
  onHome: () => void;
  onRetry?: () => void;
};

const STATES = {
  '401': { icon: ShieldAlert, code: '401', eyebrow: 'SIGN IN REQUIRED', title: 'Please sign in again', message: 'Your session has expired.' },
  '403': { icon: ShieldAlert, code: '403', eyebrow: 'ACCESS DENIED', title: 'You cannot open this page', message: 'Please contact support if you need access.' },
  '429': { icon: RefreshCw, code: '429', eyebrow: 'PLEASE WAIT', title: 'Try again in a moment', message: 'Please wait a little and try again.' },
  '404': { icon: FileQuestion, code: '404', eyebrow: 'PAGE NOT FOUND', title: 'We cannot find this page', message: 'Check the link or go back to the homepage.' },
  network: { icon: WifiOff, code: 'OFFLINE', eyebrow: 'NO CONNECTION', title: 'You are not connected', message: 'Check your internet connection and try again.' },
  server: { icon: ServerCrash, code: 'SERVICE ERROR', eyebrow: 'PLEASE TRY AGAIN', title: 'Something went wrong', message: 'Refresh the page and try again.' },
} as const;

export default function StatePage({ kind, onHome, onRetry }: Props) {
  const state = STATES[kind];
  const Icon = state.icon;

  return (
    <main className="relative isolate flex min-h-[76vh] items-center justify-center overflow-hidden bg-[#f7f8fc] px-4 py-12 sm:px-6">
      <div aria-hidden="true" className="pointer-events-none absolute -left-28 -top-32 size-80 rounded-full bg-[#dce5f5]/70 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -right-20 size-96 rounded-full bg-[#f3dfe4]/70 blur-3xl" />
      <section className="relative w-full max-w-2xl overflow-hidden rounded-[30px] border border-[#e4e9f2] bg-white shadow-[0_28px_90px_rgba(17,26,67,.12)]">
        <div className="h-1.5 bg-gradient-to-r from-[#111a43] via-[#c62839] to-[#d5a75b]" />
        <div className="px-6 py-10 text-center sm:px-12 sm:py-14">
          <img src="/images/pathway-logos/pathway-header.png" alt="University Pathway Educational Consult" className="mx-auto mb-9 h-auto max-h-14 max-w-[230px] object-contain" />
          <div className="mx-auto flex size-[76px] items-center justify-center rounded-[24px] bg-[#f1f4fa] text-[#111a43] ring-1 ring-[#e6ebf4]">
            <Icon size={34} strokeWidth={1.7} />
          </div>
          <p className="mt-7 text-[10px] font-extrabold uppercase tracking-[.24em] text-[#c62839]">{state.eyebrow}</p>
          <h1 className="mx-auto mt-3 max-w-xl font-serif text-[clamp(1.8rem,4vw,2.65rem)] font-bold leading-tight tracking-tight text-[#111a43]">{state.title}</h1>
          <p className="mx-auto mt-4 max-w-lg text-sm leading-7 text-[#65718a]">{state.message}</p>
          <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
            <button type="button" onClick={onHome} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#111a43] px-6 text-sm font-bold text-white shadow-[0_8px_20px_rgba(17,26,67,.16)] transition hover:-translate-y-0.5 hover:bg-[#202f62]"><Home size={17}/>Home</button>
            {onRetry && <button type="button" onClick={onRetry} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#dce2ec] bg-white px-6 text-sm font-bold text-[#111a43] transition hover:border-[#aebbd0] hover:bg-[#f8f9fc]"><RefreshCw size={16}/>Try again</button>}
          </div>
          <p className="mt-9 text-[10px] font-semibold tracking-[.12em] text-[#a1aabc]">UNIVERSITY PATHWAY EDUCATIONAL CONSULT</p>
        </div>
      </section>
    </main>
  );
}
