import { ArrowRight, CircleHelp, Clock3, Home, ServerCrash, ShieldAlert, WifiOff } from 'lucide-react';

type Props = {
  kind: '404' | 'network' | 'server' | '401' | '403' | '429';
  onHome: () => void;
  onRetry?: () => void;
};

const STATES = {
  '401': { icon: ShieldAlert, code: '401', eyebrow: 'SECURE SIGN-IN', title: 'Your session needs a refresh', message: 'For your security, please sign in again to continue.', detail: 'Your account and saved information remain protected.', accent: 'from-[#c62839] to-[#d5a75b]', motif: 'ACCESS' },
  '403': { icon: ShieldAlert, code: '403', eyebrow: 'RESTRICTED AREA', title: 'This page is not available to your account', message: 'You do not currently have permission to view this page.', detail: 'If you believe this is a mistake, contact the support team.', accent: 'from-[#c62839] to-[#8f1d32]', motif: 'PROTECTED' },
  '429': { icon: Clock3, code: '429', eyebrow: 'A SHORT PAUSE', title: 'Let’s take a brief moment', message: 'There have been too many requests in a short time.', detail: 'Wait a little, then try your action again.', accent: 'from-[#d5a75b] to-[#c62839]', motif: 'PAUSE' },
  '404': { icon: CircleHelp, code: '404', eyebrow: 'THE PAGE HAS MOVED ON', title: 'Looks like this page took a different path.', message: 'The address may be incorrect, or the page may have moved.', detail: 'No worries. You can head back and continue exploring University Pathway.', accent: 'from-[#c62839] to-[#d5a75b]', motif: 'LOST PATH' },
  network: { icon: WifiOff, code: 'OFFLINE', eyebrow: 'CHECK YOUR CONNECTION', title: 'We’ve lost the connection', message: 'UPEC could not reach the service just now.', detail: 'Check your internet connection. Your last action may not have been saved.', accent: 'from-[#d5a75b] to-[#111a43]', motif: 'RECONNECT' },
  server: { icon: ServerCrash, code: '500', eyebrow: 'WE’RE ON IT', title: 'Something interrupted this page', message: 'The service could not complete this request right now.', detail: 'Please try again. If the issue continues, contact UPEC support.', accent: 'from-[#111a43] to-[#c62839]', motif: 'IN PROGRESS' },
} as const;

export default function StatePage({ kind, onHome, onRetry }: Props) {
  const state = STATES[kind];
  const Icon = state.icon;

  return (
    <main className="upec-state-scene relative isolate flex min-h-[78vh] items-center justify-center overflow-hidden bg-[#f5f7fc] px-4 py-12 sm:px-6">
      <style>{`
        @keyframes upec-orbit { from { transform: rotate(0deg) translateX(9px) rotate(0deg); } to { transform: rotate(360deg) translateX(9px) rotate(-360deg); } }
        @keyframes upec-float { 0%,100% { transform: translateY(0) rotateX(0deg) rotateY(-7deg); } 50% { transform: translateY(-12px) rotateX(5deg) rotateY(7deg); } }
        @keyframes upec-glow { 0%,100% { opacity:.45; transform:scale(.94); } 50% { opacity:.85; transform:scale(1.08); } }
        .upec-state-scene { perspective: 1400px; }
        .upec-state-card { transform-style:preserve-3d; animation:upec-card-in .8s cubic-bezier(.2,.8,.2,1) both; }
        @keyframes upec-card-in { from { opacity:0; transform:translateY(24px) rotateX(7deg) scale(.97); } to { opacity:1; transform:translateY(0) rotateX(0) scale(1); } }
        .upec-state-art { transform-style:preserve-3d; animation:upec-float 6s ease-in-out infinite; }
        .upec-state-orbit { animation:upec-orbit 12s linear infinite; }
        .upec-state-glow { animation:upec-glow 5s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .upec-state-card,.upec-state-art,.upec-state-orbit,.upec-state-glow { animation:none !important; } }
      `}</style>
      <div aria-hidden="true" className="pointer-events-none absolute -left-32 -top-36 size-[28rem] rounded-full bg-[#dce5f5] opacity-80 blur-3xl"/>
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -right-24 size-[32rem] rounded-full bg-[#f3dfe4] opacity-80 blur-3xl"/>
      <div aria-hidden="true" className="upec-state-glow pointer-events-none absolute left-1/2 top-1/2 size-[min(78vw,42rem)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80 blur-3xl"/>
      <section className="upec-state-card relative grid w-full max-w-5xl overflow-hidden rounded-[30px] border border-white/90 bg-white/90 shadow-[0_35px_100px_rgba(17,26,67,.16)] backdrop-blur-xl md:grid-cols-[.92fr_1.08fr]">
        <div className="relative flex min-h-[310px] items-center justify-center overflow-hidden bg-[#101a43] px-8 py-12 md:min-h-[570px]">
          <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(213,167,91,.24),transparent_35%),radial-gradient(circle_at_80%_75%,rgba(198,40,57,.34),transparent_38%)]"/>
          <div aria-hidden="true" className="absolute inset-5 rounded-[24px] border border-white/10"/>
          <div aria-hidden="true" className="absolute -left-16 top-12 size-48 rounded-full border border-white/10"/>
          <div aria-hidden="true" className="absolute -right-20 bottom-8 size-64 rounded-full border border-white/10"/>
          <div className="upec-state-art relative z-[1] flex flex-col items-center" style={{ transform: 'translateZ(42px)' }}>
            <div className="relative grid size-56 place-items-center sm:size-64">
              <div aria-hidden="true" className="absolute inset-2 rounded-full border border-dashed border-white/20"/>
              <div aria-hidden="true" className="absolute inset-7 rounded-full border border-white/10"/>
              <div aria-hidden="true" className="upec-state-orbit absolute left-1/2 top-1/2 size-3 -ml-1.5 -mt-1.5 rounded-full bg-[#d5a75b] shadow-[0_0_24px_8px_rgba(213,167,91,.35)]"/>
              <div className="relative grid size-36 place-items-center rounded-[34px] border border-white/25 bg-gradient-to-br from-white/20 to-white/5 text-[#f6d99d] shadow-[18px_24px_50px_rgba(0,0,0,.3)] backdrop-blur-md sm:size-40" style={{ transform: 'translateZ(38px) rotateY(-10deg)' }}>
                <Icon size={58} strokeWidth={1.25}/>
                <span className="absolute -bottom-3 -right-3 rounded-xl border border-white/20 bg-[#c62839] px-3 py-1.5 text-[10px] font-black tracking-[.18em] text-white shadow-lg">{state.code}</span>
              </div>
              <span className="absolute -left-1 top-9 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[9px] font-bold tracking-[.2em] text-white/75 backdrop-blur">{state.motif}</span>
              <span className="absolute -right-3 bottom-10 size-4 rounded-md border border-[#d5a75b]/70 bg-[#d5a75b]/20 shadow-[0_0_22px_rgba(213,167,91,.25)]" style={{ transform: 'translateZ(55px) rotate(35deg)' }}/>
            </div>
            <p className="mt-5 text-[10px] font-extrabold tracking-[.32em] text-white/45">FIND YOUR WAY FORWARD</p>
          </div>
          <div className="absolute bottom-7 left-8 right-8 flex items-center justify-between text-[9px] font-bold tracking-[.2em] text-white/35">
            <span>UPEC DIGITAL CAMPUS</span><span>EST. WITH PURPOSE</span>
          </div>
        </div>
        <div className="flex flex-col justify-center px-7 py-10 sm:px-12 sm:py-14">
          <img src="/images/pathway-logos/pathway-header.png" alt="University Pathway Educational Consult" className="mb-12 h-auto max-h-12 max-w-[220px] object-contain object-left"/>
          <p className="text-[10px] font-extrabold uppercase tracking-[.24em] text-[#c62839]">{state.eyebrow}</p>
          <h1 className="mt-4 max-w-xl font-serif text-[clamp(2rem,4vw,3.15rem)] font-bold leading-[1.08] tracking-tight text-[#111a43]">{state.title}</h1>
          <p className="mt-5 max-w-lg text-sm leading-7 text-[#65718a]">{state.message}</p>
          <p className="mt-2 max-w-lg text-xs leading-6 text-[#929bad]">{state.detail}</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={onHome} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#111a43] px-6 text-sm font-bold text-white shadow-[0_10px_24px_rgba(17,26,67,.2)] transition duration-300 hover:-translate-y-1 hover:bg-[#202f62] hover:shadow-[0_16px_30px_rgba(17,26,67,.24)]">
              <Home size={17}/> Back to homepage <ArrowRight size={16}/>
            </button>
            {onRetry && <button type="button" onClick={onRetry} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#dce2ec] bg-white px-6 text-sm font-bold text-[#111a43] transition duration-300 hover:-translate-y-1 hover:border-[#c8d1e0] hover:bg-[#f8f9fc]">
              Try again <ArrowRight size={16}/>
            </button>}
          </div>
          <div className="mt-12 flex items-center gap-3 border-t border-[#edf0f5] pt-5">
            <span className="h-1 w-9 rounded-full bg-[#c62839]"/><span className="text-[9px] font-bold tracking-[.17em] text-[#9aa4b6]">UNIVERSITY PATHWAY EDUCATIONAL CONSULT</span>
          </div>
        </div>
      </section>
    </main>
  );
}
