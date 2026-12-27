import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FileCheck,
  CheckCircle2,
  Clock,
  Sparkles,
  ShieldCheck,
  AlertCircle,
  ChevronRight,
  Download,
  Calendar,
  Building,
  GraduationCap,
  ArrowRight,
  ExternalLink,
  HelpCircle,
  FileText,
  Printer,
  X,
} from 'lucide-react';
import { StudentUser } from '../../context/AuthContext';
import StudentApplicationRegister from '../StudentApplicationRegister';
import { notifyPortal } from '../../components/PortalToasts';
import StudentHostelRequests from '../StudentHostelRequests';
import CommonApplicationForm from '../CommonApplicationForm';
import ConductAcknowledgement from '../ConductAcknowledgement';
import {getStudentToken} from '../../context/AuthContext';

interface ApplicationsTabViewProps {
  currentUser: StudentUser;
  onNavigateTab: (tab: string) => void;
  correctionOpen: boolean;
  setCorrectionOpen: (open: boolean) => void;
  correctionForm: Record<string, unknown>;
  setCorrectionForm: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
  correctionBusy: boolean;
  correctionMessage: string;
  submitCorrection: (e: React.FormEvent) => Promise<void>;
  applicationHistory: Array<{ id: string; new_status: string; created_at: string }>;
  historyLoading: boolean;
  historyError: string;
}

export default function ApplicationsTabView({
  currentUser,
  onNavigateTab,
  correctionOpen,
  setCorrectionOpen,
  correctionForm,
  setCorrectionForm,
  correctionBusy,
  correctionMessage,
  submitCorrection,
  applicationHistory,
  historyLoading,
  historyError,
}: ApplicationsTabViewProps) {
  const [showRegisterNew, setShowRegisterNew] = useState(false);
  const [conductAccepted, setConductAccepted] = useState(false);
  const [paymentVerifiedForModal, setPaymentVerifiedForModal] = useState(false);
  const [applicationPaymentStatus, setApplicationPaymentStatus] = useState<'checking'|'unpaid'|'pending'|'verified'|'rejected'>('checking');
  const [paymentStatusError, setPaymentStatusError] = useState('');
  const [hasSubmittedApplicationRecord, setHasSubmittedApplicationRecord] = useState(Boolean(currentUser.application && ['submitted','under_review','approved','completed','action_required'].includes(String(currentUser.application.status).toLowerCase())));
  const [showPaymentUnlock, setShowPaymentUnlock] = useState(false);
  const refreshApplicationPaymentStatus = async () => {
    const token = getStudentToken();
    if (!token) { setApplicationPaymentStatus('unpaid'); return; }
    try {
    const apiBase = import.meta.env.VITE_API_URL || '';
    const base = apiBase.endsWith('/') ? apiBase.slice(0, -1) : apiBase;
      const response = await fetch(base + '/api/student/application-payment/receipts', { headers: { Authorization: 'Bearer ' + token } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not check application payment.');
      const receipt = (Array.isArray(data.receipts) ? data.receipts : []).find((item: any) => !item.application_id);
      setApplicationPaymentStatus(receipt?.review_status === 'verified' ? 'verified' : receipt?.review_status === 'pending' ? 'pending' : receipt?.review_status === 'rejected' ? 'rejected' : 'unpaid');
      setPaymentStatusError('');
    } catch (error) {
      setPaymentStatusError(error instanceof Error ? error.message : 'Could not check application payment.');
      setApplicationPaymentStatus('checking');
    }
  };
  useEffect(() => {
    void refreshApplicationPaymentStatus();
    const refresh = () => { void refreshApplicationPaymentStatus(); };
    const interval = window.setInterval(refresh, 20000);
    window.addEventListener('focus', refresh);
    window.addEventListener('upec:application-payment-updated', refresh);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refresh); window.removeEventListener('upec:application-payment-updated', refresh); };
  }, [currentUser.id]);

  useEffect(() => {
    let active = true;
    const token = getStudentToken();
    if (!token) { setHasSubmittedApplicationRecord(false); return; }
    const apiBase = import.meta.env.VITE_API_URL || '';
    const base = apiBase.endsWith('/') ? apiBase.slice(0, -1) : apiBase;
    const refreshApplications = async () => {
      try {
        const response = await fetch(base + '/api/student/applications/list', { headers: { Authorization: 'Bearer ' + token } });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Could not check application status.');
        const applications = Array.isArray(result.applications) ? result.applications : [];
        if (active) setHasSubmittedApplicationRecord(applications.some((item: any) => ['submitted','under_review','approved','completed','action_required'].includes(String(item.status || '').toLowerCase())));
      } catch {
        if (active) setHasSubmittedApplicationRecord(true);
      }
    };
    void refreshApplications();
    const refresh = () => { void refreshApplications(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('upec:application-submitted', refresh);
    return () => { active = false; window.removeEventListener('focus', refresh); window.removeEventListener('upec:application-submitted', refresh); };
  }, [currentUser.id]);

  // Freeze the dashboard while the application wizard is open.
  useEffect(() => {
    if (!showRegisterNew) return;
    const scrollY = window.scrollY;
    const body = document.body;
    const html = document.documentElement;
    const previousBody = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
    };
    const previousHtmlOverflow = html.style.overflow;

    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    html.style.overflow = 'hidden';

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowRegisterNew(false);
        setConductAccepted(false);
      }
    };
    window.addEventListener('keydown', closeOnEscape);

    return () => {
      window.removeEventListener('keydown', closeOnEscape);
      body.style.position = previousBody.position;
      body.style.top = previousBody.top;
      body.style.left = previousBody.left;
      body.style.right = previousBody.right;
      body.style.width = previousBody.width;
      body.style.overflow = previousBody.overflow;
      html.style.overflow = previousHtmlOverflow;
      window.scrollTo(0, scrollY);
    };
  }, [showRegisterNew]);
  const [photoStatus, setPhotoStatus] = useState<'idle'|'checking'|'ready'|'missing'|'error'>('idle');
  const [photoCheckVersion, setPhotoCheckVersion] = useState(0);
  const application = currentUser.application;
  const [subjectNameByCode, setSubjectNameByCode] = useState<Record<string, string>>({});
  const [subjectNamesLoading, setSubjectNamesLoading] = useState(false);
  useEffect(() => {
    let active = true;
    const programme = String(application?.programme || '').trim();
    if (!programme) { setSubjectNameByCode({}); return; }
    const token = getStudentToken();
    if (!token) return;
    const apiBase = import.meta.env.VITE_API_URL || '';
    const base = apiBase.endsWith('/') ? apiBase.slice(0, -1) : apiBase;
    setSubjectNamesLoading(true);
    fetch(base + '/api/student/admissions/subjects?programme=' + encodeURIComponent(programme), {
      headers: { Authorization: 'Bearer ' + token },
    })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Could not load subject names.');
        const rows = Array.isArray(data.subjects) ? data.subjects : [];
        const next: Record<string, string> = {};
        rows.forEach((row: any) => {
          const code = String(row.code || '').trim();
          const name = String(row.name || '').trim();
          if (code && name) next[code.toLowerCase()] = name;
        });
        if (active) setSubjectNameByCode(next);
      })
      .catch(() => { if (active) setSubjectNameByCode({}); })
      .finally(() => { if (active) setSubjectNamesLoading(false); });
    return () => { active = false; };
  }, [application?.programme, currentUser.id]);
  const draftKey = `upec_application_progress:${currentUser.id}`;
  const [startedDrafts, setStartedDrafts] = useState<Array<{id:string;status:'not_completed'|'completed';reference?:string;startedAt:string}>>([]);
  const syncStartedDrafts = () => {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(draftKey) || '[]');
      setStartedDrafts(Array.isArray(parsed) ? parsed : []);
    } catch { setStartedDrafts([]); }
  };
  useEffect(() => {
    syncStartedDrafts();
    window.addEventListener('upec:application-progress-changed', syncStartedDrafts);
    window.addEventListener('upec:application-submitted', syncStartedDrafts);
    window.addEventListener('storage', syncStartedDrafts);
    return () => {
      window.removeEventListener('upec:application-progress-changed', syncStartedDrafts);
      window.removeEventListener('upec:application-submitted', syncStartedDrafts);
      window.removeEventListener('storage', syncStartedDrafts);
    };
  }, [currentUser.id]);
  const startNewApplication = (resumeDraftId?:string) => {
    if (!currentUser.profileCompleted) {
      notifyPortal('info', 'Complete your student profile before starting an application.');
      onNavigateTab('profile');
      return;
    }
    if (applicationPaymentStatus !== 'verified') {
      setShowRegisterNew(true);
      if (applicationPaymentStatus === 'checking') void refreshApplicationPaymentStatus();
      return;
    }
    setShowPaymentUnlock(true);
    window.setTimeout(() => setShowPaymentUnlock(false), 2600);
    try {
      const existing = JSON.parse(window.localStorage.getItem(draftKey) || '[]') as Array<{id:string;status:'not_completed'|'completed';reference?:string;startedAt:string}>;
      const unfinished = (resumeDraftId?existing.find(item=>item.id===resumeDraftId&&item.status==='not_completed'):null)||[...existing].reverse().find(item => item.status === 'not_completed');
      const draftId = unfinished?.id || (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(36).slice(2));
      if (!unfinished) existing.push({id:draftId,status:'not_completed',startedAt:new Date().toISOString()});
      window.localStorage.setItem(draftKey, JSON.stringify(existing));
      window.sessionStorage.setItem('upec_active_application_draft', draftId);
    } catch { /* Continue with the wizard if browser storage is unavailable. */ }
    window.dispatchEvent(new Event('upec:application-progress-changed'));
    setPaymentVerifiedForModal(false);
    setConductAccepted(false);
    setShowRegisterNew(true);
  };

  useEffect(() => {
    if (!showRegisterNew || !currentUser.profileCompleted || applicationPaymentStatus !== 'verified') {
      setPhotoStatus('idle');
      return;
    }
    let active = true;
    const controller = new AbortController();
    setPhotoStatus('checking');
    const token = getStudentToken();
    if (!token) {
      setPhotoStatus('error');
      return () => { active = false; controller.abort(); };
    }
    const base = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
    // A stalled profile-photo request must never leave the application wizard
    // trapped on its preparation screen indefinitely.
    const timeoutId = window.setTimeout(() => controller.abort(), 12000);
    void fetch(base + '/api/student/profile/photo', {
      headers: { Authorization: 'Bearer ' + token },
      signal: controller.signal,
    }).then(async response => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to verify your profile photograph.');
      if (active) setPhotoStatus(data?.url ? 'ready' : 'missing');
    }).catch(() => {
      if (active) setPhotoStatus('error');
    }).finally(() => {
      window.clearTimeout(timeoutId);
    });
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [showRegisterNew, currentUser.profileCompleted, applicationPaymentStatus, photoCheckVersion]);
  const isAdmitted = application?.status === 'approved';

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white rounded-2xl border border-[#dce5f0] p-5 shadow-xs">
        <div>
          <h1 className="text-xl font-black text-[#111A43] tracking-tight">
            My Applications
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Track and manage your academic programme applications and admission decisions
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={()=>startNewApplication()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#c62839] hover:bg-[#a51b2b] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            <FileText size={14} />
            <span>{applicationPaymentStatus === 'pending' ? 'Payment under review' : applicationPaymentStatus === 'checking' ? 'Checking payment…' : '+ New Application'}</span>
          </button>
        </div>
      </div>

      {showPaymentUnlock && showRegisterNew && applicationPaymentStatus === 'verified' && createPortal(
        <div className="fixed inset-0 z-[2147483648] flex h-[100dvh] items-center justify-center overflow-hidden bg-[#081638] px-6 text-center text-white">
          <div className="relative mx-auto w-full max-w-md animate-[upec-unlock-in_.8s_cubic-bezier(.2,.8,.2,1)_both]">
            <div className="mx-auto grid size-28 place-items-center rounded-[34px] border border-[#d5a75b]/50 bg-gradient-to-br from-[#1b2a62] to-[#111A43] text-[#f2ca7b] shadow-[0_0_90px_rgba(213,167,91,.25)] [transform:perspective(700px)_rotateY(360deg)]"><ShieldCheck size={52}/></div>
            <p className="mt-8 text-[10px] font-extrabold uppercase tracking-[.28em] text-[#d5a75b]">Payment verified</p>
            <h3 className="mt-3 text-3xl font-black tracking-tight">Your application is unlocked</h3>
            <p className="mt-3 text-sm leading-6 text-white/70">Welcome to the next step of your University Pathway journey.</p>
            <div className="mx-auto mt-7 h-1 w-32 overflow-hidden rounded-full bg-white/15"><span className="block h-full w-full origin-left animate-[upec-unlock-bar_2.3s_ease-out_both] rounded-full bg-gradient-to-r from-[#c62839] via-[#d5a75b] to-[#f5d99b]"/></div>
          </div>
          <style>{`@keyframes upec-unlock-in{0%{opacity:0;transform:translateY(18px) scale(.86)}65%{opacity:1;transform:translateY(0) scale(1.04)}100%{opacity:1;transform:scale(1)}}@keyframes upec-unlock-bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}`}</style>
        </div>, document.body)}

      {showRegisterNew && createPortal(

        <div
          className="fixed inset-0 z-[2147483647] isolate flex h-[100dvh] min-h-[100svh] w-full items-center justify-center overflow-hidden bg-[#081638] p-0 sm:p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowRegisterNew(false);
              setConductAccepted(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-application-wizard-title"
            className="relative flex h-[100dvh] max-h-[100dvh] min-h-0 w-full max-w-4xl min-w-0 flex-col overflow-hidden rounded-none border-0 bg-[#f7f8fc] shadow-[0_30px_100px_rgba(0,0,0,.35)] sm:h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-2rem)] sm:rounded-[26px] sm:border sm:border-white/70"
          >
          <header className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-4 border-b border-[#e3e8f1] bg-white/95 px-5 py-4 backdrop-blur sm:px-7">
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#c62839]">Admissions · Application wizard</p>
              <h2 id="new-application-wizard-title" className="mt-1 text-lg font-black tracking-tight text-[#111A43] sm:text-xl">New Programme Application</h2>
              <p className="mt-1 hidden text-xs text-slate-500 sm:block">Follow each step to complete your application and submit your payment evidence.</p>
            </div>
            <button
              type="button"
              aria-label="Close application wizard"
              onClick={() => { setShowRegisterNew(false); setConductAccepted(false); }}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-[#c62839] hover:bg-red-50 hover:text-[#c62839]"
            >
              <X size={18}/>
            </button>
          </header>
          <div className="min-h-0 min-w-0 flex-1 overscroll-contain overflow-x-hidden overflow-y-auto px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:p-5">
          {applicationPaymentStatus !== 'verified' ? (
            <div className="mx-auto flex min-h-[65vh] w-full max-w-2xl flex-col justify-center rounded-[26px] border border-white/70 bg-white p-6 text-center shadow-[0_24px_70px_rgba(17,26,67,.14)] sm:p-10">
              <div className="mx-auto grid size-20 place-items-center rounded-[24px] bg-[#111A43] text-[#f2ca7b] shadow-xl"><ShieldCheck size={36}/></div>
              <p className="mt-6 text-[10px] font-extrabold uppercase tracking-[.22em] text-[#c62839]">University Pathway · Admissions</p>
              <h3 className="mt-2 text-2xl font-black tracking-tight text-[#111A43] sm:text-3xl">Application access is protected</h3>
              {applicationPaymentStatus === 'pending' ? <><p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-600">Your application fee receipt has been submitted and is awaiting Finance verification. You can continue as soon as it is approved.</p><div className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800"><Clock size={15}/> Payment under review</div></> : applicationPaymentStatus === 'checking' ? <p className="mt-3 text-sm text-slate-600">{paymentStatusError || 'Checking your application payment status…'}</p> : <><p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-600">The application form fee must be paid and verified before the application form can be opened. Submit your receipt in the dedicated Payments section.</p>{applicationPaymentStatus === 'rejected' && <p className="mx-auto mt-3 max-w-lg rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700">Your previous receipt was not approved. Please submit a corrected receipt for review.</p>}</>}
              <div className="mx-auto mt-7 flex w-full max-w-sm flex-col gap-3">
                <button type="button" disabled={applicationPaymentStatus === 'pending' || applicationPaymentStatus === 'checking' && !paymentStatusError} onClick={() => { const url = new URL(window.location.href); url.searchParams.set('finance','evidence'); window.history.pushState({ ...window.history.state, financeSubTab:'evidence' },'',url); window.dispatchEvent(new PopStateEvent('popstate')); setShowRegisterNew(false); onNavigateTab('payments'); }} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C62839] px-5 py-3 text-sm font-bold text-white shadow-lg shadow-[#C62839]/20 disabled:cursor-not-allowed disabled:opacity-50">Go to application payment <ArrowRight size={16}/></button>
                <button type="button" onClick={() => { setShowRegisterNew(false); void refreshApplicationPaymentStatus(); }} className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-[#111A43]">Close</button>
              </div>
            </div>
          ) : !currentUser.profileCompleted ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
              <p className="font-bold">Complete your student biodata first.</p>
              <p className="mt-1">Your application cannot be submitted until your required profile information is complete.</p>
              <button type="button" onClick={() => onNavigateTab('profile')} className="mt-3 rounded-lg bg-[#111A43] px-4 py-2 font-bold text-white">Complete biodata</button>
            </div>
          ) : photoStatus === 'checking' || photoStatus === 'idle' ? (
            <div role="status" aria-live="polite" className="relative isolate overflow-hidden rounded-[26px] border border-[#dce4ef] bg-white px-6 py-12 text-center shadow-[0_18px_48px_rgba(17,26,67,.09)] sm:px-10 sm:py-16">
              <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-[#f5e9eb] blur-3xl"/>
              <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 -left-16 size-64 rounded-full bg-[#e9eefb] blur-3xl"/>
              <div className="relative mx-auto grid size-24 place-items-center">
                <span className="absolute inset-0 animate-ping rounded-full border border-[#c62839]/20"/>
                <span className="absolute inset-2 animate-spin rounded-full border-[3px] border-transparent border-t-[#c62839] border-r-[#d5a75b]"/>
                <span className="grid size-16 place-items-center rounded-[22px] bg-[#111A43] text-[#f2ca7b] shadow-lg shadow-[#111A43]/20"><GraduationCap size={30}/></span>
                <span className="absolute -right-1 top-1 grid size-8 place-items-center rounded-full border-2 border-white bg-emerald-500 text-white shadow"><ShieldCheck size={15}/></span>
              </div>
              <p className="relative mt-7 text-[10px] font-extrabold uppercase tracking-[.22em] text-[#c62839]">UPEC · Admissions</p>
              <h3 className="relative mt-2 text-xl font-black tracking-tight text-[#111A43] sm:text-2xl">Preparing your application workspace</h3>
              <p className="relative mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">We're securely checking your student profile and getting the application form ready. This will only take a moment.</p>
              <div className="relative mx-auto mt-7 flex max-w-sm items-center justify-center gap-2 rounded-full border border-[#e4eaf3] bg-[#f8faff] px-4 py-2.5 text-xs font-semibold text-[#34446f]"><Sparkles size={15} className="text-[#c62839]"/> Verifying your profile photograph</div>
              <div className="relative mx-auto mt-5 h-1.5 max-w-sm overflow-hidden rounded-full bg-[#e9edf5]"><span className="block h-full w-1/3 animate-[upec-loading-bar_1.5s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-[#c62839] to-[#d5a75b]"/></div>
              <p className="relative mt-3 text-[11px] text-slate-400">Please keep this window open while we finish checking.</p>
            </div>
          ) : photoStatus === 'missing' ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
              <p className="font-bold">Upload your recent, clear profile photograph.</p>
              <p className="mt-1">A profile photograph is required before you can submit a programme application.</p>
              <button type="button" onClick={() => onNavigateTab('profile')} className="mt-3 rounded-lg bg-[#111A43] px-4 py-2 font-bold text-white">Upload photograph in My Profile</button>
            </div>
          ) : photoStatus === 'error' ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
              <p className="font-bold">We could not verify your profile photograph.</p>
              <button type="button" onClick={() => setPhotoCheckVersion(value => value + 1)} className="mt-3 rounded-lg border border-red-300 px-4 py-2 font-bold">Try again</button>
            </div>
          ) : !paymentVerifiedForModal ? (
            <CommonApplicationForm onPaymentVerified={() => setPaymentVerifiedForModal(true)} />
          ) : !conductAccepted ? (
            <ConductAcknowledgement
              programme={application?.programme}
              onAccepted={() => setConductAccepted(true)}
              onCancel={() => { setShowRegisterNew(false); setConductAccepted(false); }}
            />
          ) : (
            <CommonApplicationForm onPaymentVerified={() => setPaymentVerifiedForModal(true)} />
          )}
          </div>
          </section>
        </div>
      , document.body)}

      <StudentApplicationRegister studentId={currentUser.id} onStartApplication={startNewApplication} onNavigateTab={onNavigateTab} />

      {/* Main Grid: Left (Current application & details), Right (Deadlines, Actions & Updates) */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 items-start">
        {/* LEFT COLUMN: Current Application Card, Stages, Details */}
        <div className="space-y-6">
          {/* Correction Alert if needed */}
          {application?.status === 'action_required' && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 shadow-xs">
              <div className="flex items-start gap-3">
                <AlertCircle size={20} className="text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-[#111A43]">
                    Application Correction Required
                  </h3>
                  <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                    Your application was reviewed by the admissions team and requires corrections before approval. Please update your details below.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCorrectionForm({ ...application?.formData });
                      setCorrectionOpen(true);
                    }}
                    className="mt-3 px-4 py-2 rounded-xl bg-[#c62839] text-white text-xs font-bold hover:bg-[#a51b2b] cursor-pointer"
                  >
                    Open Correction Form
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Inline Correction Form Modal */}
          {correctionOpen && application && (
            <div className="rounded-2xl border-2 border-[#d5a75b] bg-white p-6 shadow-md">
              <h3 className="font-bold text-base text-[#111A43]">
                Review &amp; Correct Application Information
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Programme and session cannot be changed. Update other fields and submit for re-review.
              </p>
              <form onSubmit={submitCorrection} className="mt-4 space-y-3.5">
                {Object.entries(correctionForm)
                  .filter(([k, v]) => typeof v === 'string' && !['programmeCategory', 'preferredSession'].includes(k))
                  .map(([k, v]) => (
                    <label key={k} className="block text-xs font-bold text-[#111A43]">
                      <span className="capitalize">{k.replace(/([A-Z])/g, ' $1')}</span>
                      <input
                        value={String(v)}
                        maxLength={500}
                        onChange={(e) => setCorrectionForm((prev) => ({ ...prev, [k]: e.target.value }))}
                        className="mt-1 block w-full rounded-xl border border-slate-300 p-2.5 font-normal text-xs"
                      />
                    </label>
                  ))}
                {correctionMessage && (
                  <p className="text-xs text-red-600 font-semibold">{correctionMessage}</p>
                )}
                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setCorrectionOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold text-[#111A43]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={correctionBusy}
                    className="px-4 py-2 rounded-xl bg-[#c62839] text-xs font-bold text-white disabled:opacity-50"
                  >
                    {correctionBusy ? 'Submitting...' : 'Resubmit for Review'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Current Application Hero Card */}
          {!application ? (
            <div className="bg-white rounded-2xl border border-[#dce5f0] p-8 text-center shadow-xs">
              <div className="w-14 h-14 rounded-2xl bg-[#edf3ff] text-[#2456a0] flex items-center justify-center mx-auto mb-4">
                <GraduationCap size={28} />
              </div>
              {startedDrafts.some(item => item.status === 'not_completed') && !hasSubmittedApplicationRecord ? (
                <>
                  <h2 className="text-lg font-bold text-[#111A43]">Application in Progress</h2>
                  <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-5">You have started your programme application but have not submitted it yet. Continue to complete the remaining steps.</p>
                  <span className="inline-flex rounded-full bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">Not completed</span>
                  <div><button type="button" onClick={() => { const draft = [...startedDrafts].reverse().find(item => item.status === 'not_completed'); startNewApplication(draft?.id); }} disabled={applicationPaymentStatus === 'pending' || applicationPaymentStatus === 'checking'} className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#c62839] hover:bg-[#a51b2b] text-white text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50">{applicationPaymentStatus === 'pending' ? 'Payment under review' : applicationPaymentStatus === 'checking' ? 'Checking payment…' : 'Continue Application'} <ArrowRight size={15}/></button></div>
                </>
              ) : (
                <>
                  <h2 className="text-lg font-bold text-[#111A43]">No Active Application</h2>
                  <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-5">You have not started a programme application yet. Start an application for IJMB, O’Level or JAMB from the applications list above.</p>
                  <button type="button" onClick={()=>startNewApplication()} disabled={applicationPaymentStatus === 'pending' || applicationPaymentStatus === 'checking'} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#c62839] hover:bg-[#a51b2b] text-white text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"><FileText size={15}/>{applicationPaymentStatus === 'pending' ? 'Payment under review' : 'Start New Application'}</button>
                </>
              )}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 sm:p-7 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-6 border-b border-slate-100">
                <div className="flex items-start gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#111A43] to-[#1c3275] text-white flex items-center justify-center shrink-0 shadow-sm">
                    <GraduationCap size={24} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
                        Reference: {application.referenceNumber}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        isAdmitted
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        {application.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <h2 className="mt-1 text-lg font-black text-[#111A43]">
                      {application.programme}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Session: {application.session || 'Current'} · Center: {application.studyCenter || 'Designated Center'}
                    </p>
                  </div>
                </div>

                {/* Progress Donut / Indicator */}
                <div className="flex items-center gap-3.5 bg-slate-50 border border-slate-100 rounded-2xl p-3 self-start">
                  <div className="relative w-12 h-12 flex items-center justify-center">
                    <svg className="w-12 h-12 -rotate-90" viewBox="0 0 36 36">
                      <path
                        className="text-slate-200"
                        strokeWidth="3.5"
                        stroke="currentColor"
                        fill="none"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      />
                      <path
                        className={isAdmitted ? 'text-emerald-500' : 'text-[#c62839]'}
                        strokeDasharray={`${isAdmitted ? 100 : 75}, 100`}
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        stroke="currentColor"
                        fill="none"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      />
                    </svg>
                    <span className="absolute text-[11px] font-black text-[#111A43]">
                      {isAdmitted ? '100%' : '75%'}
                    </span>
                  </div>
                  <div className="text-left text-xs leading-tight">
                    <strong className="block font-bold text-[#111A43]">Application</strong>
                    <span className="text-[11px] text-slate-500">
                      {isAdmitted ? 'Approved' : 'Stage 3 of 4'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4 Application Stages Stepper */}
              <div className="pt-6">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">
                  Application Stages &amp; Approval Stepper
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 relative">
                  {/* Step 1 */}
                  <div className="flex flex-col items-center text-center p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold shadow-xs">
                      <CheckCircle2 size={16} />
                    </div>
                    <span className="mt-2 text-xs font-bold text-[#111A43]">1. Biodata</span>
                    <span className="text-[10px] text-emerald-700 font-semibold">Completed</span>
                  </div>

                  {/* Step 2 */}
                  <div className="flex flex-col items-center text-center p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center text-xs font-bold shadow-xs">
                      <CheckCircle2 size={16} />
                    </div>
                    <span className="mt-2 text-xs font-bold text-[#111A43]">2. Application</span>
                    <span className="text-[10px] text-emerald-700 font-semibold">Submitted</span>
                  </div>

                  {/* Step 3 */}
                  <div className="flex flex-col items-center text-center p-3 rounded-xl bg-amber-50/60 border border-amber-200">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shadow-xs ${
                      isAdmitted ? 'bg-emerald-500 text-white' : 'bg-[#c62839] text-white animate-pulse'
                    }`}>
                      {isAdmitted ? <CheckCircle2 size={16} /> : <Clock size={16} />}
                    </div>
                    <span className="mt-2 text-xs font-bold text-[#111A43]">3. Review</span>
                    <span className={`text-[10px] font-semibold ${isAdmitted ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {isAdmitted ? 'Verified' : 'Under Review'}
                    </span>
                  </div>

                  {/* Step 4 */}
                  <div className="flex flex-col items-center text-center p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                      isAdmitted ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500'
                    }`}>
                      {isAdmitted ? <CheckCircle2 size={16} /> : 4}
                    </div>
                    <span className="mt-2 text-xs font-bold text-[#111A43]">4. Decision</span>
                    <span className={`text-[10px] font-semibold ${isAdmitted ? 'text-emerald-700' : 'text-slate-400'}`}>
                      {isAdmitted ? 'Admitted' : 'Pending'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Quick Actions Footer */}
              <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">Registered Subjects:</span>
                  {(application.chosenSubjects || []).length > 0 ? (
                    application.chosenSubjects.map((subj: string) => {
                      const subjectName = subjectNameByCode[String(subj).trim().toLowerCase()];
                      return (
                        <span
                          key={subj}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-[#111A43] font-semibold text-xs border border-slate-200"
                        >
                          {subjectName || (subjectNamesLoading ? 'Loading subject…' : 'Subject name unavailable')}
                        </span>
                      );
                    })
                  ) : (
                    <span className="text-xs text-slate-400">None specified</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('documents')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111A43] hover:bg-[#1c3275] text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    <FileText size={14} />
                    <span>Upload Documents</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* If admitted, Hostel Requests module */}
          {isAdmitted && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
              <StudentHostelRequests />
            </div>
          )}

          {/* Application Status History Table */}
          {application && (
            <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-extrabold text-[#111A43]">
                    Application Status History &amp; Audits
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Logged timeline of admissions committee updates
                  </p>
                </div>
                <span className="text-xs font-mono font-bold text-slate-400">
                  {application.referenceNumber}
                </span>
              </div>

            {historyLoading ? (
              <p className="text-xs text-slate-500 py-6 text-center">Loading status logs...</p>
            ) : historyError ? (
              <p className="text-xs text-red-600 py-4">{historyError}</p>
            ) : applicationHistory.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                <p>Application successfully received by the Admissions Registry.</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Further status updates will appear here as your credentials are verified.
                </p>
              </div>
            ) : (
              <ol className="mt-4 space-y-3">
                {applicationHistory.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                  >
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <strong className="block font-bold text-[#111A43] capitalize">
                        {item.new_status.replace(/_/g, ' ')}
                      </strong>
                      <span className="text-[11px] text-slate-400">
                        {new Date(item.created_at).toLocaleString()}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
          )}
        </div>

        {/* RIGHT COLUMN: Deadlines, Next Actions, Admission Updates */}
        <div className="space-y-6">
          {/* Application Deadlines Card */}
          <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <Calendar size={18} className="text-[#c62839]" />
              <h3 className="text-sm font-extrabold text-[#111A43]">
                Application Deadlines
              </h3>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] uppercase font-bold text-[#c62839] block">
                  Cohort A Closing Date
                </span>
                <strong className="text-sm font-bold text-[#111A43] block mt-0.5">
                  15 November 2026
                </strong>
                <p className="text-[11px] text-slate-500 mt-1">
                  Late registrations subject to administrative surcharge.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] uppercase font-bold text-slate-500 block">
                  Document Clearance Window
                </span>
                <strong className="text-sm font-bold text-[#111A43] block mt-0.5">
                  25 November 2026
                </strong>
                <p className="text-[11px] text-slate-500 mt-1">
                  Upload all academic testimonials prior to verification day.
                </p>
              </div>
            </div>
          </div>

          {/* Required Next Actions */}
          <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <AlertCircle size={18} className="text-[#c62839]" />
              <h3 className="text-sm font-extrabold text-[#111A43]">
                Required Next Actions
              </h3>
            </div>
            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-amber-50/60 border border-amber-200">
                <Clock size={16} className="text-amber-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <strong className="font-bold text-[#111A43] block">
                    Upload WAEC/NECO Result Slip
                  </strong>
                  <span className="text-[11px] text-slate-600">
                    Provide clear scan for subject clearance
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200">
                <CheckCircle2 size={16} className="text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <strong className="font-bold text-[#111A43] block">
                    Student Profile Verification
                  </strong>
                  <span className="text-[11px] text-emerald-800">Completed &amp; logged</span>
                </div>
              </div>
            </div>
          </div>

          {/* Need Assistance */}
          <div className="bg-gradient-to-br from-[#111A43] to-[#1c3275] rounded-2xl p-6 text-white shadow-md">
            <h3 className="text-sm font-extrabold flex items-center gap-2">
              <HelpCircle size={18} className="text-[#d5a75b]" />
              <span>Admissions Support</span>
            </h3>
            <p className="mt-2 text-xs text-slate-200 leading-relaxed">
              Have questions regarding programme eligibility, study centers, or document clearance?
            </p>
            <button
              type="button"
              onClick={() => onNavigateTab('messages')}
              className="mt-4 w-full py-2.5 rounded-xl bg-[#c62839] hover:bg-[#a51b2b] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Message Admissions Team
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
