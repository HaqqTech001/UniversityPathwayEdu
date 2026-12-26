import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  CheckCircle2,
  Clock,
  AlertCircle,
  Download,
  UploadCloud,
  FileText,
  DollarSign,
  Calendar,
  HelpCircle,
  Check,
  ArrowLeft,
  Building,
  Copy,
} from 'lucide-react';
import { StudentUser } from '../../context/AuthContext';
import { getStudentToken } from '../../context/AuthContext';
import StudentPaymentHistory from '../StudentPaymentHistory';
import StudentFeeStatement from '../StudentFeeStatement';
import StudentMonthlyFees from '../StudentMonthlyFees';
import StudentOnlinePayment from './StudentOnlinePayment';
import StudentRegistrationTransfer from './StudentRegistrationTransfer';
import StudentBankInstructions from '../StudentBankInstructions';

interface PaymentsTabViewProps {
  currentUser: StudentUser;
  onNavigateTab: (tab: string) => void;
}

export default function PaymentsTabView({
  currentUser,
  onNavigateTab,
}: PaymentsTabViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'history' | 'online' | 'channels' | 'evidence' | 'statement'>(() => {
    const value = new URLSearchParams(window.location.search).get('finance');
    return ['history','online','channels','evidence','statement'].includes(value || '') ? value as 'history' | 'online' | 'channels' | 'evidence' | 'statement' : 'overview';
  });
  const navigateFinance = (tab: typeof activeSubTab, replace = false) => {
    setActiveSubTab(tab);
    const url = new URL(window.location.href);
    if (tab === 'overview') url.searchParams.delete('finance'); else url.searchParams.set('finance', tab);
    window.history[replace ? 'replaceState' : 'pushState']({ ...window.history.state, financeSubTab: tab }, '', url);
  };
  useEffect(() => {
    const onPopState = () => {
      const value = new URLSearchParams(window.location.search).get('finance');
      setActiveSubTab(['history','online','channels','evidence','statement'].includes(value || '') ? value as 'history' | 'online' | 'channels' | 'evidence' | 'statement' : 'overview');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [bankTransferType, setBankTransferType] = useState<'registration' | 'monthly'>('registration');
  const [refreshKey, setRefreshKey] = useState(0);
  const [evidencePreview, setEvidencePreview] = useState('');
  const [bankAccount,setBankAccount]=useState<{bank_name:string;account_name:string;account_number:string}|null>(null);
  const [bankError,setBankError]=useState('');
  const [applicationFee,setApplicationFee]=useState<{amount_ngn:number;effective_month:string}|null>(null);
  const [applicationFeeError,setApplicationFeeError]=useState('');
  useEffect(()=>{const token=getStudentToken();if(!token)return;const controller=new AbortController();fetch((import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'')+'/api/student/application-payment/fee',{headers:{Authorization:'Bearer '+token},signal:controller.signal}).then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'Application fee is not available.');return data;}).then(data=>{if(!controller.signal.aborted)setApplicationFee(data.fee||null);}).catch(error=>{if(!controller.signal.aborted)setApplicationFeeError(error instanceof Error?error.message:'Application fee is unavailable.');});return()=>controller.abort();},[refreshKey]);
  useEffect(()=>{
    const token=getStudentToken();
    if(!token){setBankError('Sign in to view the verified payment account.');return;}
    const controller=new AbortController();
    fetch((import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'')+'/api/student/finance/bank-account',{headers:{Authorization:'Bearer '+token},signal:controller.signal})
      .then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'Bank account could not be verified.');return data;})
      .then(data=>{if(data.account)setBankAccount(data.account);else setBankError('No active payment account is configured.');})
      .catch(error=>{if(!controller.signal.aborted)setBankError(error instanceof Error?error.message:'Unable to load payment account.');});
    return ()=>controller.abort();
  },[refreshKey]);


  const [receiptRecords,setReceiptRecords]=useState<Array<{id:string;review_status:string;created_at:string;application_id:string|null}>>([]);
  const [receiptError,setReceiptError]=useState('');
  const [receiptLoading,setReceiptLoading]=useState(true);
  const [receiptReload,setReceiptReload]=useState(0);
  useEffect(()=>{const refresh=()=>{setRefreshKey(value=>value+1);setReceiptReload(value=>value+1);};window.addEventListener('upec-app-pull-refresh',refresh);return()=>window.removeEventListener('upec-app-pull-refresh',refresh);},[]);
  useEffect(()=>{
    const token=getStudentToken();
    if(!token){setReceiptLoading(false);setReceiptError('Sign in to see your receipts.');return;}
    const controller=new AbortController();
    setReceiptLoading(true);
    fetch((import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'')+'/api/student/application-payment/receipts',{headers:{Authorization:'Bearer '+token},signal:controller.signal})
      .then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'Could not load receipts.');return data;})
      .then(data=>{setReceiptRecords(data.receipts||[]);setReceiptError('');})
      .catch(error=>{if(!controller.signal.aborted)setReceiptError(error instanceof Error?error.message:'Could not load receipts.');})
      .finally(()=>{if(!controller.signal.aborted)setReceiptLoading(false);});
    return ()=>controller.abort();
  },[receiptReload]);

  const [feeSummary,setFeeSummary]=useState<{total:number;paid:number;count:number;nextDueDate:string|null}|null>(null);
  const [feeSummaryError,setFeeSummaryError]=useState('');
  useEffect(()=>{
    const token=getStudentToken();
    if(!token){setFeeSummaryError('Sign in to view your fee summary.');return;}
    const controller=new AbortController();
    const base=(import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'');
    const headers={Authorization:'Bearer '+token};
    Promise.all(['/api/student/finance/registration-invoices','/api/student/finance/monthly-fees'].map(async path=>{
      const response=await fetch(base+path,{headers,signal:controller.signal});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw Error(data.error||'Could not load programme fees.');
      return data;
    })).then(([registration,monthly])=>{
      const invoices=[...(registration.invoices||[]).map((x:any)=>({charge:Number(x.fee_amount_ngn),paid:Number(x.amount_paid_ngn),dueOn:x.due_on||null})),...(monthly.fees||[]).map((x:any)=>({charge:Number(x.amount_due_ngn),paid:Number(x.amount_paid_ngn),dueOn:x.due_on||null}))];
      const today=new Date();today.setHours(0,0,0,0);
      const nextDueDate=invoices.filter(x=>x.dueOn&&Number.isFinite(Date.parse(x.dueOn))&&x.charge>x.paid&&new Date(x.dueOn+'T00:00:00').getTime()>=today.getTime()).map(x=>x.dueOn as string).sort((a,b)=>Date.parse(a)-Date.parse(b))[0]||null;
      if(!controller.signal.aborted){setFeeSummary({total:invoices.reduce((n,x)=>n+(Number.isFinite(x.charge)?x.charge:0),0),paid:invoices.reduce((n,x)=>n+(Number.isFinite(x.paid)?x.paid:0),0),count:invoices.length,nextDueDate});setFeeSummaryError('');}
    }).catch(error=>{if(!controller.signal.aborted)setFeeSummaryError(error instanceof Error?error.message:'Unable to load fee summary.');});
    return ()=>controller.abort();
  },[refreshKey]);
  const formatNaira=(amount:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2}).format(amount);
  const [copiedBankDetail,setCopiedBankDetail]=useState('');
  const copyBankDetail=async(label:string,value:string)=>{
    try{
      if(navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else {const field=document.createElement('textarea');field.value=value;field.setAttribute('readonly','');field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);field.select();const ok=document.execCommand('copy');field.remove();if(!ok)throw Error('Copy unavailable');}
      setCopiedBankDetail(label);window.setTimeout(()=>setCopiedBankDetail(current=>current===label?'':current),1800);
    }catch{setEvidenceError('Copy is unavailable here. You can select the payment detail and copy it manually.');}
  };

  // Evidence Form State
  const [evidenceSuccess, setEvidenceSuccess] = useState('');
  const [showEvidenceModal, setShowEvidenceModal] = useState(false);
  const [evidenceError,setEvidenceError]=useState('');
  const [evidenceReceiptId,setEvidenceReceiptId]=useState<string|null>(null);




  const [evidenceFile,setEvidenceFile]=useState<File|null>(null);
  useEffect(() => { if (!evidenceFile) { setEvidencePreview(''); return; } const url = URL.createObjectURL(evidenceFile); setEvidencePreview(url); return () => URL.revokeObjectURL(url); }, [evidenceFile]);
  const [evidenceUploading,setEvidenceUploading]=useState(false);
  const handleEvidenceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEvidenceSuccess('');setEvidenceError('');
    setEvidenceReceiptId(null);
    if(!evidenceFile){setEvidenceError('Choose a payment receipt before submitting.');return;}
    if(!['application/pdf','image/jpeg','image/png'].includes(evidenceFile.type)||evidenceFile.size<1||evidenceFile.size>5242880){setEvidenceError('Choose a PDF, JPG or PNG receipt up to 5 MB.');return;}
    const token=getStudentToken();
    if(!token){setEvidenceError('Sign in before submitting payment evidence.');return;}
    setEvidenceUploading(true);
    try{
      const base=(import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'')+'/api/student/application-payment';
      const request=async(path:string,body:object)=>{
        const response=await fetch(base+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
        const data=await response.json().catch(()=>({}));
        if(!response.ok)throw Error(data.error||'Payment evidence service rejected the request.');
        return data;
      };
      const signed=await request('/upload-url',{mimeType:evidenceFile.type,sizeBytes:evidenceFile.size});
      if(typeof signed.signedUrl!=='string'||!signed.signedUrl.startsWith('https://')||typeof signed.path!=='string'||!signed.path)throw Error('The server did not provide a valid secure upload destination.');
      const upload=await fetch(signed.signedUrl,{method:'PUT',headers:{'Content-Type':evidenceFile.type},body:evidenceFile});
      if(!upload.ok)throw Error('Receipt storage upload failed.');
      const confirmed=await request('/confirm',{path:signed.path,mimeType:evidenceFile.type});
      if(!confirmed.receipt?.id)throw Error('Receipt was not confirmed by the server.');
      setEvidenceReceiptId(confirmed.receipt.id);
      setReceiptReload(value=>value+1);
      setEvidenceSuccess('Application payment receipt received for review. Reference: '+confirmed.receipt.id+'. This is not a verified payment.');
      setEvidenceFile(null);
      setShowEvidenceModal(false);
      window.dispatchEvent(new Event('upec:application-payment-updated'));
    }catch(error){setEvidenceError(error instanceof Error?error.message:'Unable to submit receipt.');}
    finally{setEvidenceUploading(false);}
  };

  return (
    <div className="space-y-6">
      {activeSubTab === 'overview' ? <>
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0"><h1 className="text-xl font-extrabold tracking-tight text-[#111A43] sm:text-2xl">Student Billing &amp; Payments</h1><p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500 sm:text-sm">Your programme fees, payment activity and available payment services.</p></div>

      </header>

      {/* Finance summary */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {/* Card 1: Total Fees */}
        <div className="min-w-0 rounded-xl border border-[#dce5f0] bg-white p-3 shadow-sm sm:rounded-2xl sm:p-5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Total Programme Fees
          </span>
          <strong className="mt-1 block break-words text-base font-extrabold tabular-nums text-[#111A43] sm:text-lg">
            {feeSummaryError?'N/A':feeSummary===null?'—':feeSummary.count===0?'N/A':formatNaira(feeSummary.total)}
          </strong>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {feeSummaryError?'Summary unavailable':'Registration and monthly invoices'}
          </span>
        </div>

        {/* Card 2: Amount Paid */}
        <div className="min-w-0 rounded-xl border border-[#dce5f0] bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Amount Paid
            </span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
              {feeSummary?.paid>0 ? 'Verified payments' : 'No verified payments'}
            </span>
          </div>
          <strong className="mt-1 block break-words text-base font-extrabold tabular-nums text-emerald-700 sm:text-lg">
            {feeSummaryError?'N/A':feeSummary===null?'—':feeSummary.count===0?'N/A':formatNaira(feeSummary.paid)}
          </strong>
          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
            <div className="bg-emerald-500 h-full rounded-full transition-all duration-700" style={{width:(feeSummary&&feeSummary.total>0?Math.min(100,Math.max(0,feeSummary.paid/feeSummary.total*100)):0)+'%'}} />
          </div>
        </div>

        {/* Card 3: Outstanding Balance */}
        <div className="min-w-0 rounded-xl border border-[#dce5f0] bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Outstanding Balance
          </span>
          <strong className="mt-1 block break-words text-base font-extrabold tabular-nums text-[#c62839] sm:text-lg">
            {feeSummaryError?'N/A':feeSummary===null?'—':feeSummary.count===0?'N/A':formatNaira(Math.max(0,feeSummary.total-feeSummary.paid))}
          </strong>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {feeSummaryError?'Summary unavailable':'Based on issued invoices'}
          </span>
        </div>

        {/* Card 4: Next Payment Due */}
        <div className="min-w-0 rounded-xl border border-[#dce5f0] bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Next Payment Due
          </span>
          <strong className="mt-1 block text-base font-extrabold text-[#111A43] sm:text-lg">{feeSummaryError?'N/A':feeSummary?.nextDueDate?new Date(feeSummary.nextDueDate+'T00:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}):'Not set'}</strong>
          <span className="mt-1 block text-[10px] text-slate-500">{feeSummaryError?'Due date unavailable':feeSummary?.nextDueDate?'Earliest upcoming outstanding invoice':'No upcoming due date supplied'}</span>
        </div>
      </div>

      <div className="mt-6 flex items-center gap-3"><span className="text-[10px] font-bold uppercase tracking-[.16em] text-slate-500">Finance workspaces</span><span className="h-px flex-1 bg-slate-200"/></div>
      </> : <header className="flex min-w-0 items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex min-w-0 items-center gap-3"><button type="button" onClick={()=>navigateFinance('overview')} aria-label="Back to finance overview" title="Back to finance overview" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-[#111A43] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C62839]"><ArrowLeft size={18}/></button><div className="min-w-0"><h1 className="truncate text-lg font-extrabold text-[#111A43] sm:text-xl">{({online:'Pay online',channels:'Bank transfer',history:'Payment history',evidence:'Application payment receipt',statement:'Fee structure & statement'})[activeSubTab]}</h1><p className="mt-0.5 text-xs text-slate-500">{({online:'Choose an outstanding invoice and complete your payment securely.',channels:'View the institution’s verified bank details and submit transfer evidence.',history:'A clear record of payments verified by the Finance Office.',evidence:'Submit and track application payment evidence.',statement:'Understand your programme charges, issued invoices, balances and verified receipts.'})[activeSubTab]}</p></div></div>
      </header>}
      {activeSubTab === 'overview' && <section aria-label="Finance workspaces" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {[
          {id:'online',title:'Pay online',description:'Pay an outstanding invoice using the secure online payment service.',icon:CreditCard,tone:'navy'},
          {id:'channels',title:'Bank transfer',description:'View verified bank details and submit transfer evidence.',icon:Building,tone:'red'},
          {id:'history',title:'Payment history',description:'Browse payments confirmed by the Finance Office.',icon:Clock,tone:'light'},
          {id:'statement',title:'Fee structure',description:'Understand programme charges, invoices, billing periods and balances.',icon:FileText,tone:'light'},
          {id:'evidence',title:'Submit application receipt',description:'Upload and track your application payment evidence.',icon:UploadCloud,tone:'light'},
        ].map(action=>{const Icon=action.icon;return <button key={action.id} type="button" onClick={()=>navigateFinance(action.id as typeof activeSubTab)} className="group flex min-h-[142px] min-w-0 flex-col items-start rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[#111A43]/30 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C62839]/40 sm:min-h-[156px] sm:rounded-2xl sm:p-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F7F8FC] text-[#C62839]"><Icon size={19}/></span><strong className="mt-3 text-sm font-extrabold text-[#111A43]">{action.title}</strong><span className="mt-1 text-[11px] leading-5 text-slate-500 sm:text-xs">{action.description}</span><span className="mt-auto pt-3 text-[11px] font-bold text-[#C62839]">Open workspace <span aria-hidden="true">→</span></span>
        </button>})}
      </section>}
            {activeSubTab !== 'overview' && <section className="min-w-0 space-y-5">
        {activeSubTab === 'online' && <StudentOnlinePayment />}
        {activeSubTab === 'history' && <StudentPaymentHistory />}
        {activeSubTab === 'channels' && <div className="min-w-0 space-y-5">
          <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#111A43] via-[#192958] to-[#293d79] p-5 text-white shadow-[0_18px_45px_rgba(17,26,67,.16)] sm:p-7">
            <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border border-white/10 bg-white/[.03]"/>
            <div className="relative flex flex-wrap items-start justify-between gap-4"><div className="max-w-2xl"><span className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#f0cf8c]">Secure bank transfer</span><h2 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">One place for every transfer.</h2><p className="mt-2 text-sm leading-6 text-white/65">Check the official account details, choose the fee you're paying, and submit your evidence for Finance review.</p></div><span className="grid h-14 w-14 place-items-center rounded-2xl border border-white/15 bg-white/10 text-[#f0cf8c]"><Building size={26}/></span></div>
            <div className="relative mt-5 grid grid-cols-3 gap-2 border-t border-white/10 pt-4 text-[10px] font-bold text-white/70"><span>01 · Confirm account</span><span>02 · Make transfer</span><span>03 · Submit receipt</span></div>
          </div>
          <StudentBankInstructions/>
          <section className="overflow-hidden rounded-[22px] border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-4 sm:p-5"><span className="text-[10px] font-extrabold uppercase tracking-[.16em] text-[#C62839]">Choose payment category</span><h3 className="mt-1 text-base font-black text-[#111A43]">Which fee are you paying?</h3><p className="mt-1 text-xs text-slate-500">Select the matching invoice type. Your receipt will be linked to that invoice for Finance review.</p>
              <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-[#F2F4F9] p-1.5">
                <button type="button" onClick={()=>setBankTransferType('registration')} aria-pressed={bankTransferType==='registration'} className={'rounded-lg px-3 py-3 text-left transition '+(bankTransferType==='registration'?'bg-white text-[#111A43] shadow-sm ring-1 ring-[#111A43]/10':'text-slate-500 hover:text-[#111A43]')}><span className="block text-xs font-extrabold">Registration fee</span><span className="mt-1 block text-[10px]">Programme / session</span></button>
                <button type="button" onClick={()=>setBankTransferType('monthly')} aria-pressed={bankTransferType==='monthly'} className={'rounded-lg px-3 py-3 text-left transition '+(bankTransferType==='monthly'?'bg-white text-[#111A43] shadow-sm ring-1 ring-[#111A43]/10':'text-slate-500 hover:text-[#111A43]')}><span className="block text-xs font-extrabold">Monthly tuition</span><span className="mt-1 block text-[10px]">Billing month</span></button>
              </div>
            </div>
            <div className="p-4 sm:p-5">
              {bankTransferType==='registration' ? <StudentRegistrationTransfer showBankInstructions={false}/> : <StudentMonthlyFees/>}
            </div>
          </section>
        </div>}
        {activeSubTab === 'evidence' && (() => {
          const latestUnlinked = receiptRecords.find(receipt => !receipt.application_id);
          const pendingReceipt = latestUnlinked?.review_status === 'pending';
          const verifiedReceipt = latestUnlinked?.review_status === 'verified';
          return <div className="rounded-2xl border border-[#dce5f0] bg-white p-5 sm:p-6">
            <h3 className="text-sm font-extrabold text-[#111A43]">Application payment receipt</h3>
            <p className="mt-1 text-xs text-slate-500">This upload is for the application form fee only. It is separate from tuition and programme fees.</p>
            <div className="mt-5 grid min-w-0 gap-4 lg:grid-cols-2">
              <article className="group relative min-w-0 overflow-hidden rounded-[22px] border border-[#24366f] bg-gradient-to-br from-[#111A43] via-[#182858] to-[#263b78] p-4 text-white shadow-[0_18px_42px_rgba(17,26,67,.20)] sm:p-5">
                <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full border border-white/10 bg-white/[.035]"/><div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-16 h-52 w-52 rounded-full border border-[#d5a75b]/20"/>
                <div className="relative flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-2.5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/15 bg-white/10 text-[#f0c979]"><Building size={19}/></span><div><p className="text-[9px] font-extrabold uppercase tracking-[.2em] text-white/60">Payment method 01</p><h4 className="mt-0.5 text-sm font-extrabold tracking-wide">Bank transfer</h4></div></div><span className="shrink-0 rounded-full border border-emerald-300/25 bg-emerald-300/10 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-wider text-emerald-200">Available now</span></div>
                <div className="relative mt-5 flex items-center justify-between"><div className="grid h-8 w-11 place-items-center rounded-md border border-[#f2d28e]/50 bg-gradient-to-br from-[#f5dfa8] via-[#d6b66f] to-[#a98743] shadow-inner"><span className="h-5 w-7 rounded border border-[#8d713c]/50"/></div><span className="text-[9px] font-bold uppercase tracking-[.2em] text-white/45">Official payment account</span></div>
                {bankAccount?<><div className="relative mt-5 rounded-xl border border-white/10 bg-white/[.07] p-3.5 backdrop-blur-sm sm:p-4"><p className="text-[9px] font-bold uppercase tracking-[.18em] text-white/55">Account number</p><div className="mt-1.5 flex min-w-0 items-center justify-between gap-2"><p className="min-w-0 break-all font-mono text-[clamp(1.15rem,4vw,1.65rem)] font-black tracking-[.12em] text-white">{bankAccount.account_number}</p><button type="button" onClick={()=>void copyBankDetail('number',bankAccount.account_number)} aria-label="Copy account number" title="Copy account number" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d5a75b]">{copiedBankDetail==='number'?<Check size={16}/>:<Copy size={15}/>}</button></div></div>
                  <div className="relative mt-3 grid min-w-0 grid-cols-2 gap-3"><div className="min-w-0"><p className="text-[9px] font-bold uppercase tracking-[.16em] text-white/50">Bank</p><div className="mt-1 flex min-w-0 items-center gap-1.5"><p className="min-w-0 break-words text-xs font-bold text-white sm:text-sm">{bankAccount.bank_name}</p><button type="button" onClick={()=>void copyBankDetail('bank',bankAccount.bank_name)} aria-label="Copy bank name" title="Copy bank name" className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-white/70 transition hover:bg-white/10 hover:text-white">{copiedBankDetail==='bank'?<Check size={13}/>:<Copy size={12}/>}</button></div></div><div className="min-w-0"><p className="text-[9px] font-bold uppercase tracking-[.16em] text-white/50">Account name</p><div className="mt-1 flex min-w-0 items-center gap-1.5"><p className="min-w-0 break-words text-xs font-bold text-white sm:text-sm">{bankAccount.account_name}</p><button type="button" onClick={()=>void copyBankDetail('name',bankAccount.account_name)} aria-label="Copy account name" title="Copy account name" className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-white/70 transition hover:bg-white/10 hover:text-white">{copiedBankDetail==='name'?<Check size={13}/>:<Copy size={12}/>}</button></div></div></div>
                  <div className="relative mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3"><span className="text-[9px] font-semibold uppercase tracking-[.16em] text-white/45">University Pathway · Admissions</span><span className="text-[9px] font-extrabold uppercase tracking-[.18em] text-[#e9c77e]">Secure transfer</span></div>{copiedBankDetail&&<p role="status" className="relative mt-2 text-[10px] font-semibold text-[#f4d995]">✓ {copiedBankDetail==='number'?'Account number':copiedBankDetail==='name'?'Account name':'Bank name'} copied</p>}</>:<div className="relative mt-5 rounded-xl border border-white/15 bg-white/[.07] p-4"><p className="text-xs leading-5 text-white/80">{bankError||'Loading verified bank details…'}</p></div>}
                <div className="relative mt-4 rounded-xl border border-[#f0d28d]/20 bg-[#f0d28d]/[.08] p-3"><p className="text-[9px] font-bold uppercase tracking-[.16em] text-[#f1d99f]/70">Official application fee</p><p className="mt-1 text-xl font-black tabular-nums text-white">{applicationFee?formatNaira(applicationFee.amount_ngn):applicationFeeError?'Unavailable': 'Loading fee…'}</p><p className="mt-1 text-[9px] leading-4 text-white/55">{applicationFee?'Effective '+new Date(applicationFee.effective_month+'T00:00:00').toLocaleDateString('en-NG',{month:'long',year:'numeric'}):applicationFeeError?'Contact Admissions before transferring.':'Fetching the approved fee from Admissions.'}</p></div><p className="relative mt-3 text-[10px] leading-5 text-white/55">Use the copy icons to avoid typing errors, then upload your receipt for Finance verification.</p>
              </article>
              <article className="relative flex min-w-0 flex-col overflow-hidden rounded-[22px] border border-dashed border-slate-300 bg-gradient-to-br from-[#f8f9fc] to-[#edf1f8] p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-2.5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-[#111A43]"><CreditCard size={19}/></span><div><p className="text-[9px] font-extrabold uppercase tracking-[.2em] text-slate-400">Payment method 02</p><h4 className="mt-0.5 text-sm font-extrabold text-[#111A43]">Online payment</h4></div></div><span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-wider text-amber-800">Coming soon</span></div>
                <div className="relative mt-5 flex-1 overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div aria-hidden="true" className="absolute -right-8 -top-8 h-28 w-28 rounded-full bg-[#111A43]/[.035]"/><div className="relative flex items-center justify-between"><span className="grid h-8 w-11 place-items-center rounded-md border border-slate-200 bg-gradient-to-br from-slate-100 to-slate-300"><span className="h-5 w-7 rounded border border-slate-400/50"/></span><CreditCard size={22} className="text-[#111A43]/35"/></div><p className="relative mt-6 font-mono text-lg font-bold tracking-[.16em] text-slate-300">•••• •••• •••• ••••</p><div className="relative mt-4 flex items-end justify-between gap-2"><div><p className="text-[8px] font-bold uppercase tracking-[.16em] text-slate-400">Secure checkout</p><p className="mt-1 text-xs font-extrabold text-[#111A43]">Card · Bank · Other channels</p></div><span className="rounded-lg bg-slate-100 px-2 py-1 text-[8px] font-extrabold uppercase tracking-wider text-slate-400">Disabled</span></div></div>
                <p className="mt-4 text-[11px] leading-5 text-slate-500">Online checkout will appear here when the payment gateway is fully configured and verified. No online charge can be made yet.</p><button type="button" disabled className="mt-4 w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-xs font-bold text-slate-400">Coming Soon</button>
              </article>
            </div>            {evidenceSuccess&&<p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{evidenceSuccess}</p>}
            {pendingReceipt ? <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-sm font-bold text-amber-900">Receipt awaiting verification</p><p className="mt-1 text-xs leading-5 text-amber-800">Your receipt has been received. You cannot submit another receipt while Finance is reviewing this one.</p><p className="mt-3 break-all font-mono text-[11px] text-amber-900">Reference: {latestUnlinked.id}</p></div> : verifiedReceipt ? <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4"><p className="flex items-center gap-2 text-sm font-bold text-emerald-900"><CheckCircle2 size={16}/> Application fee verified</p><p className="mt-1 text-xs leading-5 text-emerald-800">Finance has approved this payment. Your application form is now unlocked. You do not need to upload another receipt.</p><p className="mt-3 break-all font-mono text-[11px] text-emerald-900">Reference: {latestUnlinked.id}</p><button type="button" onClick={()=>onNavigateTab('applications')} className="mt-4 rounded-xl bg-[#111A43] px-4 py-2.5 text-xs font-bold text-white">Continue to application</button></div> : <button type="button" onClick={()=>{setEvidenceError('');setEvidenceFile(null);setShowEvidenceModal(true);}} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#C62839] px-5 py-3 text-xs font-bold text-white"><UploadCloud size={15}/> Submit application fee receipt</button>}
            {latestUnlinked?.review_status === 'rejected' && <p className="mt-3 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">Your previous receipt was rejected. Submit a corrected receipt to continue.</p>}
            <div className="mt-6 border-t border-slate-100 pt-5"><h4 className="text-xs font-extrabold text-[#111A43]">Submitted receipts</h4>
              {receiptLoading?<p className="mt-3 text-xs text-slate-500">Loading receipts…</p>:receiptError?<p role="alert" className="mt-3 text-xs text-red-700">{receiptError}</p>:receiptRecords.length===0?<p className="mt-3 text-xs text-slate-500">No application receipts submitted yet.</p>:<div className="mt-3 grid gap-3 sm:grid-cols-2">{receiptRecords.map(receipt=><article key={receipt.id} className="min-w-0 rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-[#f7f8fc] p-4 shadow-sm"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-[9px] font-extrabold uppercase tracking-[.16em] text-slate-400">Application payment receipt</p><time className="mt-1 block text-[11px] text-slate-500">{new Date(receipt.created_at).toLocaleString('en-NG')}</time></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-[9px] font-extrabold capitalize ${receipt.review_status==='verified'?'bg-emerald-50 text-emerald-700':receipt.review_status==='rejected'?'bg-rose-50 text-rose-700':'bg-amber-50 text-amber-800'}`}>{receipt.review_status.replace(/_/g,' ')}</span></div><div className="mt-3 flex min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5"><div className="min-w-0"><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Receipt reference</p><p className="mt-1 break-all font-mono text-[10px] font-bold text-[#111A43]">{receipt.id}</p></div><button type="button" onClick={()=>void copyBankDetail('receipt-'+receipt.id,receipt.id)} aria-label="Copy receipt reference" title="Copy receipt reference" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-[#F7F8FC] text-[#111A43] hover:bg-slate-100">{copiedBankDetail==='receipt-'+receipt.id?<Check size={15}/>:<Copy size={14}/>}</button></div></article>)}</div>}
            </div>
            {showEvidenceModal && <div className="fixed inset-0 z-[2147483647] flex h-[100dvh] items-center justify-center overflow-y-auto bg-[#081638]/90 p-3 sm:p-6" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!evidenceUploading)setShowEvidenceModal(false);}}>
              <section role="dialog" aria-modal="true" aria-labelledby="application-receipt-title" className="my-auto max-h-[94dvh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
                <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#C62839]">Admissions payment</p><h4 id="application-receipt-title" className="mt-1 text-lg font-black text-[#111A43]">Submit payment receipt</h4><p className="mt-1 text-xs leading-5 text-slate-500">Upload the bank transfer receipt for your application fee. Finance will verify it before application access is unlocked.</p></div><button type="button" aria-label="Close receipt upload" disabled={evidenceUploading} onClick={()=>setShowEvidenceModal(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600">✕</button></div>
                <form onSubmit={handleEvidenceSubmit} className="mt-5 space-y-4">
                  <label className="block text-xs font-bold text-[#111A43]">Receipt file<input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={evidenceUploading} onChange={event=>{setEvidenceFile(event.target.files?.[0]||null);setEvidenceError('');}} className="mt-2 block w-full rounded-xl border border-dashed border-slate-300 bg-[#F7F8FC] p-3 text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#111A43] file:px-3 file:py-2 file:text-xs file:font-bold file:text-white"/></label>
                  {evidenceFile&&<div className="rounded-xl border border-slate-200 bg-[#F7F8FC] p-3"><div className="flex items-center justify-between gap-2"><span className="min-w-0 truncate text-xs font-bold text-[#111A43]">{evidenceFile.name}</span><span className="shrink-0 text-[10px] text-slate-500">{(evidenceFile.size/1048576).toFixed(2)} MB</span></div>{evidenceFile.type.startsWith('image/')?<img src={evidencePreview} alt="Selected receipt preview" className="mt-3 max-h-64 w-full rounded-lg bg-white object-contain"/>:<iframe title="Selected receipt PDF preview" src={evidencePreview} className="mt-3 h-64 w-full rounded-lg border border-slate-200 bg-white"/>}</div>}
                  {evidenceError&&<p role="alert" className="text-xs text-red-700">{evidenceError}</p>}
                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" disabled={evidenceUploading} onClick={()=>setShowEvidenceModal(false)} className="rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-[#111A43]">Cancel</button><button type="submit" disabled={evidenceUploading||!evidenceFile} className="rounded-xl bg-[#C62839] px-5 py-3 text-xs font-bold text-white disabled:opacity-50">{evidenceUploading?'Uploading receipt…':'Submit receipt for review'}</button></div>
                </form>
              </section>
            </div>}
          </div>;
        })()}
        {activeSubTab === 'statement' && <StudentFeeStatement/>}
      </section>}
    </div>
  );
}
