import { ArrowRight, CircleHelp, Clock3, Home, ServerCrash, ShieldAlert, WifiOff } from 'lucide-react';

type Props = {
  kind: '404' | 'network' | 'server' | '401' | '403' | '429';
  onHome: () => void;
  onRetry?: () => void;
};

const STATES = {
  '401': { icon: ShieldAlert, code: '401', eyebrow: 'SECURE SIGN-IN', title: 'Your session needs a refresh', message: 'For your security, please sign in again to continue.', detail: 'Your account and saved information remain protected.' },
  '403': { icon: ShieldAlert, code: '403', eyebrow: 'RESTRICTED AREA', title: 'This page is not available to your account', message: 'You do not currently have permission to view this page.', detail: 'If you believe this is a mistake, contact the support team.' },
  '429': { icon: Clock3, code: '429', eyebrow: 'A SHORT PAUSE', title: 'Let’s take a brief moment', message: 'There have been too many requests in a short time.', detail: 'Wait a little, then try your action again.' },
  '404': { icon: CircleHelp, code: '404', eyebrow: 'THE PAGE HAS MOVED ON', title: 'We can’t find that page', message: 'The link may be outdated, or the page may have moved to another place.', detail: 'You can return to the homepage and continue from there.' },
  network: { icon: WifiOff, code: 'CONNECTION', eyebrow: 'CHECK YOUR CONNECTION', title: 'We’ve lost the connection', message: 'UPEC could not reach the service just now.', detail: 'Check your internet connection. Your last action may not have been saved.' },
  server: { icon: ServerCrash, code: 'SERVICE STATUS', eyebrow: 'WE’RE ON IT', title: 'Something interrupted this page', message: 'The service could not complete this request right now.', detail: 'Please try again. If the issue continues, contact UPEC support.' },
} as const;

export default function StatePage({ kind, onHome, onRetry }: Props) {
  const state = STATES[kind];
  const Icon = state.icon;

  return (
    <main className="relative isolate flex min-h-[78vh] items-center justify-center overflow-hidden bg-[#f7f8fc] px-4 py-12 sm:px-6">
      <div aria-hidden="true" className="pointer-events-none absolute -left-28 -top-32 size-80 rounded-full bg-[#dce5f5]/80 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -right-20 size-96 rounded-full bg-[#f3dfe4]/75 blur-3xl" />
      <section className="relative w-full max-w-2xl overflow-hidden rounded-[30px] border border-[#e4e9f2] bg-white shadow-[0_28px_90px_rgba(17,26,67,.12)]">
        <div className="h-1.5 bg-gradient-to-r from-[#111a43] via-[#c62839] to-[#d5a75b]" />
        <div className="px-6 py-10 text-center sm:px-12 sm:py-14">
          <img src="/images/pathway-logos/pathway-header.png" alt="University Pathway Educational Consult" className="mx-auto mb-9 h-auto max-h-14 max-w-[230px] object-contain" />
          <div className="mx-auto flex size-[82px] items-center justify-center rounded-[26px] bg-[#f1f4fa] text-[#111a43] ring-1 ring-[#e6ebf4] shadow-sm">
            <Icon size={36} strokeWidth={1.65} />
          </div>
          <p className="mt-7 text-[10px] font-extrabold uppercase tracking-[.24em] text-[#c62839]">{state.eyebrow}</p>
          <h1 className="mx-auto mt-3 max-w-xl font-serif text-[clamp(1.8rem,4vw,2.65rem)] font-bold leading-tight tracking-tight text-[#111a43]">{state.title}</h1>
          <p className="mx-auto mt-4 max-w-lg text-sm leading-7 text-[#65718a]">{state.message}</p>
          <p className="mx-auto mt-2 max-w-lg text-xs leading-6 text-[#929bad]">{state.detail}</p>
          <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
            <button type="button" onClick={onHome} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#111a43] px-6 text-sm font-bold text-white shadow-[0_8px_20px_rgba(17,26,67,.16)] transition hover:-translate-y-0.5 hover:bg-[#202f62]">
              <Home size={17} /> Go to homepage
            </button>
            {onRetry && <button type="button" onClick={onRetry} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#dce2ec] bg-white px-6 text-sm font-bold text-[#111a43] transition hover:border-[#aebbd0] hover:bg-[#f8f9fc]">
              Try again <ArrowRight size={16} />
            </button>}
          </div>
          <p className="mt-9 text-[10px] font-semibold tracking-[.12em] text-[#a1aabc]">UNIVERSITY PATHWAY EDUCATIONAL CONSULT</p>
        </div>
      </section>
    </main>
  );
}
