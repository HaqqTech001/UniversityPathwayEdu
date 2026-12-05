import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  CheckCircle2,
  Clock,
  AlertCircle,
  Download,
  Copy,
  UploadCloud,
  FileText,
  DollarSign,
  Calendar,
  HelpCircle,
  Building,
  ShieldCheck,
  Check,
} from 'lucide-react';
import { StudentUser } from '../../context/AuthContext';
import { getStudentToken } from '../../context/AuthContext';
import StudentPaymentHistory from '../StudentPaymentHistory';
import StudentFeeStatement from '../StudentFeeStatement';
import StudentRegistrationFees from '../StudentRegistrationFees';
import StudentMonthlyFees from '../StudentMonthlyFees';
import StudentOnlinePayment from './StudentOnlinePayment';
import StudentRegistrationTransfer from './StudentRegistrationTransfer';

interface PaymentsTabViewProps {
  currentUser: StudentUser;
  onNavigateTab: (tab: string) => void;
}

export default function PaymentsTabView({
  currentUser,
  onNavigateTab,
}: PaymentsTabViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<'history' | 'online' | 'channels' | 'evidence' | 'statement'>('history');
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [bankAccount,setBankAccount]=useState<{bank_name:string;account_name:string;account_number:string}|null>(null);
  const [bankError,setBankError]=useState('');
  useEffect(()=>{
    const token=getStudentToken();
    if(!token){setBankError('Sign in to view the verified payment account.');return;}
    const controller=new AbortController();
    fetch((import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'')+'/api/student/finance/bank-account',{headers:{Authorization:'Bearer '+token},signal:controller.signal})
      .then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'Bank account could not be verified.');return data;})
      .then(data=>{if(data.account)setBankAccount(data.account);else setBankError('No active payment account is configured.');})
      .catch(error=>{if(!controller.signal.aborted)setBankError(error instanceof Error?error.message:'Unable to load payment account.');});
    return ()=>controller.abort();
  },[]);


  const [receiptRecords,setReceiptRecords]=useState<Array<{id:string;review_status:string;created_at:string;application_id:string|null}>>([]);
  const [receiptError,setReceiptError]=useState('');
  const [receiptLoading,setReceiptLoading]=useState(true);
  const [receiptReload,setReceiptReload]=useState(0);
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

  const [feeSummary,setFeeSummary]=useState<{total:number;paid:number;count:number}|null>(null);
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
      const invoices=[...(registration.invoices||[]).map((x:any)=>({charge:Number(x.fee_amount_ngn),paid:Number(x.amount_paid_ngn)})),...(monthly.fees||[]).map((x:any)=>({charge:Number(x.amount_due_ngn),paid:Number(x.amount_paid_ngn)}))];
      if(!controller.signal.aborted)setFeeSummary({total:invoices.reduce((n,x)=>n+(Number.isFinite(x.charge)?x.charge:0),0),paid:invoices.reduce((n,x)=>n+(Number.isFinite(x.paid)?x.paid:0),0),count:invoices.length});
    }).catch(error=>{if(!controller.signal.aborted)setFeeSummaryError(error instanceof Error?error.message:'Unable to load fee summary.');});
    return ()=>controller.abort();
  },[]);
  const formatNaira=(amount:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2}).format(amount);

  // Evidence Form State
  const [evidenceSuccess, setEvidenceSuccess] = useState('');
  const [evidenceError,setEvidenceError]=useState('');
  const [evidenceReceiptId,setEvidenceReceiptId]=useState<string|null>(null);


  const copyToClipboard = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedAccount(true);
    setTimeout(() => setCopiedAccount(false), 3000);
  };

  const [evidenceFile,setEvidenceFile]=useState<File|null>(null);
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
    }catch(error){setEvidenceError(error instanceof Error?error.message:'Unable to submit receipt.');}
    finally{setEvidenceUploading(false);}
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white rounded-2xl border border-[#dce5f0] p-5 shadow-xs">
        <div>
          <h1 className="text-xl font-black text-[#111A43] tracking-tight">
            Student Billing &amp; Payments
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Track tuition schedules, payment history, official receipts and financial clearance
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveSubTab('evidence')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#c62839] hover:bg-[#a51b2b] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            <UploadCloud size={14} />
            <span>+ Upload Payment Evidence</span>
          </button>
        </div>
      </div>

      {/* 4 Summary KPI Metric Cards (Matching Mockup) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Fees */}
        <div className="bg-white rounded-2xl border border-[#dce5f0] p-5 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Total Programme Fees
          </span>
          <strong className="text-2xl font-black text-[#111A43] block mt-1">
            {feeSummaryError?'Unavailable':feeSummary===null?'Loading…':feeSummary.count===0?'No invoices':formatNaira(feeSummary.total)}
          </strong>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {feeSummaryError||'Issued registration and monthly invoices'}
          </span>
        </div>

        {/* Card 2: Amount Paid */}
        <div className="bg-white rounded-2xl border border-[#dce5f0] p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Amount Paid
            </span>
            <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
              {feeSummary?.count ? 'Recorded payments' : 'Awaiting invoices'}
            </span>
          </div>
          <strong className="text-2xl font-black text-emerald-700 block mt-1">
            {feeSummaryError?'Unavailable':feeSummary===null?'Loading…':feeSummary.count===0?'No invoices':formatNaira(feeSummary.paid)}
          </strong>
          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
            <div className="bg-emerald-500 h-full rounded-full w-0" />
          </div>
        </div>

        {/* Card 3: Outstanding Balance */}
        <div className="bg-white rounded-2xl border border-[#dce5f0] p-5 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Outstanding Balance
          </span>
          <strong className="text-2xl font-black text-[#c62839] block mt-1">
            {feeSummaryError?'Unavailable':feeSummary===null?'Loading…':feeSummary.count===0?'No invoices':formatNaira(Math.max(0,feeSummary.total-feeSummary.paid))}
          </strong>
          <span className="text-[11px] text-slate-500 mt-1 block">
            {feeSummaryError||'Based on issued invoices'}
          </span>
        </div>

        {/* Card 4: Next Payment Due */}
        <div className="bg-white rounded-2xl border border-[#dce5f0] p-5 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Next Payment Due
          </span>
          <strong className="text-2xl font-black text-[#111A43] block mt-1">
            Not scheduled
          </strong>
          <span className="text-[11px] font-semibold text-amber-700 mt-1 block">
            Awaiting verified fee schedule
          </span>
        </div>
      </div>

      {/* Primary payment choices: keep both channels visible before the detailed finance tabs. */}
      <section aria-label="Choose a payment method" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <button type="button" onClick={() => setActiveSubTab('online')} className="group rounded-2xl border-2 border-[#111A43] bg-[#111A43] p-5 text-left text-white shadow-sm transition hover:bg-[#1b285d]">
          <span className="flex items-center justify-between gap-3"><span className="text-[10px] font-extrabold uppercase tracking-[.16em] text-white/70">Option 1 · Online</span><CreditCard size={20}/></span>
          <strong className="mt-3 block text-base font-black">Pay securely on the website</strong>
          <span className="mt-1 block text-xs leading-5 text-white/75">Choose an outstanding invoice and continue to Bachs hosted checkout.</span>
          <span className="mt-4 inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-bold text-[#111A43]">Pay online <span aria-hidden="true">→</span></span>
        </button>
        <button type="button" onClick={() => setActiveSubTab('channels')} className="group rounded-2xl border border-[#dce5f0] bg-white p-5 text-left shadow-sm transition hover:border-[#c62839] hover:shadow-md">
          <span className="flex items-center justify-between gap-3"><span className="text-[10px] font-extrabold uppercase tracking-[.16em] text-[#c62839]">Option 2 · Bank transfer</span><Building size={20} className="text-[#c62839]"/></span>
          <strong className="mt-3 block text-base font-black text-[#111A43]">Transfer to the official account</strong>
          <span className="mt-1 block text-xs leading-5 text-slate-600">View the institution's active bank details, then submit the matching payment evidence for review.</span>
          <span className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-[#F7F8FC] px-3 py-2 text-xs font-bold text-[#111A43]">View bank details <span aria-hidden="true">→</span></span>
        </button>
      </section>

      {/* Navigation Subtabs */}
      <div className="flex items-center gap-2 border-b border-[#dce5f0] pb-2">
        {[
          { id: 'history', label: 'Payment History' },
          { id: 'online', label: 'Pay Online' },
          { id: 'channels', label: 'Approved Payment Channels' },
          { id: 'evidence', label: 'Upload Payment Evidence' },
          { id: 'statement', label: 'Fee Statement & Schedule' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSubTab(tab.id as any)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === tab.id
                ? 'bg-[#111A43] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Grid: Left (Active Subtab Content), Right (Reminders, FAQs, Support) */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 items-start">
        {/* LEFT COLUMN */}
        <div className="space-y-6">
          {activeSubTab === 'online' && <StudentOnlinePayment />}

          {/* Server-backed payment ledger: no fabricated transactions. */}
          {activeSubTab === 'history' && <StudentPaymentHistory />}

          {/* Subtab 2: Approved Payment Channels */}
          {activeSubTab === 'channels' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
                <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
                  <Building size={20} className="text-[#c62839]" />
                  <div>
                    <h2 className="text-sm font-extrabold text-[#111A43]">
                      Official Institutional Bank Account Details
                    </h2>
                    <p className="text-xs text-slate-500">
                      Remit all tuition and application fees exclusively to the official UPEC corporate accounts
                    </p>
                  </div>
                </div>

                <div className="mt-5 p-5 rounded-2xl bg-gradient-to-br from-[#f8faff] to-[#eef3ff] border border-blue-200/60 space-y-4">
                  {bankError && <p role="alert" className="text-xs text-red-700">{bankError}</p>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <span className="text-slate-400 font-bold uppercase text-[10px] block">
                        Bank Name
                      </span>
                      <strong className="text-sm font-bold text-[#111A43] block mt-0.5">
                        {bankAccount?.bank_name || 'Unavailable'}
                      </strong>
                    </div>

                    <div>
                      <span className="text-slate-400 font-bold uppercase text-[10px] block">
                        Account Name
                      </span>
                      <strong className="text-sm font-bold text-[#111A43] block mt-0.5">
                        {bankAccount?.account_name || 'Unavailable'}
                      </strong>
                    </div>

                    <div className="sm:col-span-2">
                      <span className="text-slate-400 font-bold uppercase text-[10px] block">
                        Account Number
                      </span>
                      <div className="flex items-center gap-3 mt-1">
                        <strong className="text-xl font-mono font-black text-[#111A43] tracking-wider">
                          {bankAccount?.account_number || 'Unavailable'}
                        </strong>
                        <button
                          type="button"
                          onClick={() => bankAccount && copyToClipboard(bankAccount.account_number)}
                          disabled={!bankAccount}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#111A43] hover:bg-slate-50 shadow-xs cursor-pointer"
                        >
                          {copiedAccount ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                          <span>{copiedAccount ? 'Copied!' : 'Copy Number'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-blue-200/50 text-xs text-[#1e3a6a] flex items-start gap-2">
                    <ShieldCheck size={16} className="text-[#2456a0] shrink-0 mt-0.5" />
                    <span>
                      <strong>Payment Narration Rule:</strong> Always specify your Student ID (or Application Reference) and Surname in your bank transfer narration to enable immediate automated verification.
                    </span>
                  </div>
                </div>
              </div>
              <StudentRegistrationTransfer />
            </div>
          )}

          {/* Subtab 3: Upload Payment Evidence */}
          {activeSubTab === 'evidence' && (
            <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
              <div className="flex items-center gap-2 pb-4 border-b border-slate-100">
                <UploadCloud size={20} className="text-[#c62839]" />
                <div>
                  <h2 className="text-sm font-extrabold text-[#111A43]">
                    Submit Bank Transfer Receipt / Teller
                  </h2>
                  <p className="text-xs text-slate-500">
                    Upload your proof of payment for bursary clearance and official receipt generation
                  </p>
                </div>
              </div>

              {evidenceSuccess && (
                <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                  <span>{evidenceSuccess}</span>
                </div>
              )}

              <section className="mt-5 rounded-xl border border-slate-200 p-4" aria-label="Submitted application payment receipts">
                <h3 className="text-xs font-bold text-[#111A43] mb-2">Your submitted application receipts</h3>
                <button type="button" className="text-xs text-[#c62839] font-bold underline mb-2" disabled={receiptLoading} onClick={()=>setReceiptReload(value=>value+1)}>Refresh receipt statuses</button>
                {receiptLoading ? <p className="text-xs text-slate-600">Loading receipts…</p> :
                  receiptError ? <p role="alert" className="text-xs text-red-700">{receiptError}</p> :
                  receiptRecords.length===0 ? <p className="text-xs text-slate-600">No application receipts submitted yet.</p> :
                  <ul className="space-y-2">{receiptRecords.map(receipt=><li key={receipt.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 text-xs">
                    <span className="font-mono break-all">{receipt.id}</span>
                    <span className="flex flex-col gap-1"><span className="font-bold capitalize">{receipt.review_status.replace(/_/g,' ')}</span><time dateTime={receipt.created_at} className="text-slate-500">{new Date(receipt.created_at).toLocaleString()}</time>{receipt.application_id && <span className="text-slate-500">Linked to application</span>}</span>
                  </li>)}</ul>}
              </section>
              <form onSubmit={handleEvidenceSubmit} className="mt-5 space-y-4 max-w-lg">
                <p className="text-xs font-semibold text-amber-800">This upload is for application payment receipts only. Monthly tuition receipts require a separate finance workflow.</p>
                <div>
                  <label className="block text-xs font-bold text-[#111A43] mb-1">
                    Upload Transfer Screenshot or Receipt (PDF/JPG)
                  </label>
                  <label
                    className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-6 text-center cursor-pointer hover:border-red-600 hover:bg-red-50"
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      const file = event.dataTransfer.files?.[0];
                      if (file && !evidenceUploading) {setEvidenceFile(file);setEvidenceError('');}
                    }}
                  >
                    <UploadCloud size={28} className="text-red-700" />
                    <span className="text-xs font-bold">{evidenceFile?.name || 'Drag and drop your receipt here'}</span>
                    <span className="text-xs text-slate-600">or Browse files from your device</span>
                    <span className="text-xs text-slate-500">PDF, JPG, PNG - up to 5 MB</span>
                    <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="sr-only" aria-label="Browse payment receipt files" disabled={evidenceUploading} onChange={(event) => {setEvidenceFile(event.target.files?.[0] || null);setEvidenceError('');}} />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={evidenceUploading||!evidenceFile}
                  className="px-5 py-2.5 rounded-xl bg-[#c62839] hover:bg-[#a51b2b] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                >
                  {evidenceUploading ? "Uploading receipt…" : "Submit Application Payment Receipt"}
                </button>
                {evidenceError && <p role="alert" className="text-xs font-semibold text-red-700">{evidenceError}</p>}
              </form>
            </div>
          )}

          {/* Subtab 4: Statement */}
          {activeSubTab === 'statement' && (
            <div className="space-y-6">
              <StudentFeeStatement />
              <StudentRegistrationFees />
              <StudentMonthlyFees />
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Sidebar Widgets */}
        <div className="space-y-6">
          {/* Payment Reminders Card */}
          <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <Calendar size={18} className="text-[#c62839]" />
              <h3 className="text-sm font-extrabold text-[#111A43]">
                Payment Reminder
              </h3>
            </div>
            <div className="mt-3 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-[#111A43]">
              <strong className="block text-amber-900 font-bold mb-1">Payment Schedule</strong>
              <p className="text-slate-700 leading-relaxed">
                Your next payment date and outstanding balance will appear on your issued fee statement. Contact the accounts office if you need clarification.
              </p>
            </div>
          </div>

          {/* Stamped Receipt Info */}
          <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
            <h3 className="text-sm font-extrabold text-[#111A43] pb-3 border-b border-slate-100">
              Need an Official Stamped Receipt?
            </h3>
            <p className="mt-3 text-xs text-slate-600 leading-relaxed">
              Official physical stamped receipts can be collected from the Bursary desk during campus clearance upon presenting your bank transfer alert or portal invoice.
            </p>
          </div>

          {/* FAQs */}
          <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
            <h3 className="text-sm font-extrabold text-[#111A43] pb-3 border-b border-slate-100">
              Payment FAQs
            </h3>
            <div className="mt-3 space-y-2.5 text-xs text-slate-600">
              <div>
                <strong className="text-[#111A43] block">How long does verification take?</strong>
                <span className="text-[11px] text-slate-500">Verification depends on the accounts office; only confirmed payments appear as verified.</span>
              </div>
              <div className="pt-2 border-t border-slate-100">
                <strong className="text-[#111A43] block">Can fees be paid in instalments?</strong>
                <span className="text-[11px] text-slate-500">Instalment arrangements depend on your programme and issued fee statement.</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
