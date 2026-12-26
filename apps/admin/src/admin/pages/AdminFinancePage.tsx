import React, { useEffect, useState } from 'react';
import ReceiptReviewPanel from '../components/ReceiptReviewPanel';
import FeeRateManager from '../components/FeeRateManager';
import InvoiceManager from '../components/InvoiceManager';
import RegistrationInvoiceManager from '../components/RegistrationInvoiceManager';
import BankAccountManager from '../components/BankAccountManager';
import ServicePaymentReview from '../components/ServicePaymentReview';
import {
  CreditCard,
  DollarSign,
  Receipt,
  AlertCircle,
  TrendingUp,
  Plus,
  Search,
  Filter,
  Calendar,
  ChevronDown,
  FileText,
  MoreVertical,
  MoreHorizontal,
  Edit2,
  CheckCircle2,
  Clock,
  XCircle,
  ChevronLeft,
  ChevronRight,
  Download,
} from 'lucide-react';

interface Transaction {
  id: string;
  name: string;
  appId: string;
  reference: string;
  billingPeriod: string;
  programme: 'IJMB' | 'JAMB' | 'WAEC' | '—';
  paymentType: 'Registration Fee' | 'Lesson Fee' | 'Hostel Fee' | 'Exam Fee' | 'Other Fee';
  amount: string;
  date: string;
  status: 'Paid' | 'Pending' | 'Failed';
  proofValid: boolean;
  avatar: string;
}
type LedgerEntry = {
  id:string;type:string;amount_ngn:number;reference:string;recorded_at:string;
  invoice?:{id?:string;student_account_id?:string;student_name?:string|null;programme_code?:string;billing_month?:string;academic_session?:string}|null;
};
const mapLedgerEntry=(entry:LedgerEntry):Transaction=>({
  id:entry.id,
  name:entry.invoice?.student_name||entry.invoice?.student_account_id||'Student account unavailable',
  appId:entry.invoice?.id||'—',
  reference:entry.reference||'—',
  billingPeriod:entry.invoice?.billing_month||entry.invoice?.academic_session||'—',
  programme:(entry.invoice?.programme_code||'—') as Transaction['programme'],
  paymentType:entry.type==='registration'?'Registration Fee':'Lesson Fee',
  amount:new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN'}).format(entry.amount_ngn),
  date:new Date(entry.recorded_at).toLocaleDateString('en-NG'),status:'Paid',proofValid:false,avatar:''
});


type FinanceTab = 'Overview' | 'Bank Accounts' | 'Transactions' | 'Fee Catalogue' | 'Monthly Invoices' | 'Registration Invoices' | 'Receipt Review' | 'Extramural Payments' | 'Reports';
const financeTabs: FinanceTab[] = ['Overview','Bank Accounts','Fee Catalogue','Monthly Invoices','Registration Invoices','Receipt Review','Extramural Payments','Transactions','Reports'];
export default function AdminFinancePage() {
  const [activeTab,setActiveTab]=useState<FinanceTab>('Overview');
  useEffect(()=>{
    try{
      const hashQuery=window.location.hash.split('?')[1]||'';
      if(new URLSearchParams(hashQuery).has('receiptId'))setActiveTab('Receipt Review');
      const raw=sessionStorage.getItem('upec_admin_pending_notification_target');
      if(!raw)return;
      const target=JSON.parse(raw) as {actionUrl?:string;category?:string};
      if(target.category==='application'&&String(target.actionUrl||'').includes('receiptId='))setActiveTab('Receipt Review');
    }catch{/* Ignore malformed notification context. */}
  },[]);
  const [refreshKey,setRefreshKey]=useState(0);
  const [pendingReceiptCount,setPendingReceiptCount]=useState(0);
  useEffect(()=>{
    let active=true;
    const loadPending=async()=>{
      const token=sessionStorage.getItem('upec_admin_session');if(!token)return;
      try{
        const apiRoot=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'')+'/api/staff/finance/';
        const headers={Authorization:'Bearer '+token};
        const responses=await Promise.all(['registration-receipts','monthly-receipts','application-receipts'].map(route=>fetch(apiRoot+route+'?status=pending',{headers})));
        const results=await Promise.all(responses.map(async response=>({ok:response.ok,data:await response.json().catch(()=>({}))})));
        if(active&&results.every(result=>result.ok))setPendingReceiptCount(results.reduce((total,result)=>total+(Number(result.data.total)||0),0));
      }catch{/* Keep the last known count; the review page can be refreshed manually. */}
    };
    void loadPending();
    const timer=window.setInterval(loadPending,30000);
    const refresh=()=>void loadPending();
    window.addEventListener('upec-admin-refresh-active-module',refresh);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener('upec-admin-refresh-active-module',refresh);};
  },[refreshKey]);
  useEffect(()=>{const refresh=()=>setRefreshKey(value=>value+1);window.addEventListener('upec-admin-refresh-active-module',refresh);return()=>window.removeEventListener('upec-admin-refresh-active-module',refresh);},[]);
  const [selectedType, setSelectedType] = useState('All Types');
  const [selectedProgramme, setSelectedProgramme] = useState('All Programmes');
  const [searchFilter, setSearchFilter] = useState('');
  const [page,setPage]=useState(1);
  const [pageSize,setPageSize]=useState(10);

  const [summary,setSummary]=useState<{
    invoiceCount:number;billedNgn:number;paidNgn:number;outstandingNgn:number;
    unpaid:number;partial:number;settled:number;waived?:number;
    programmes?:{programmeCode:string;invoices:number;billedNgn:number;paidNgn:number}[];
    registration?:{invoiceCount:number;billedNgn:number;paidNgn:number;outstandingNgn:number;programmes?:{programmeCode:string;invoices:number;billedNgn:number;paidNgn:number}[]};
  }|null>(null);
  const [summaryError,setSummaryError]=useState('');
  const [reportMonth,setReportMonth]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    const token=sessionStorage.getItem('upec_admin_session');
    if(!token)return;
    setSummaryError('');
    fetch((import.meta.env.VITE_API_URL||'').replace(/\/$/,'')+'/api/staff/finance/summary'+(reportMonth?'?month='+encodeURIComponent(reportMonth):''),{headers:{Authorization:'Bearer '+token},signal:controller.signal})
    .then(async res=>{const data=await res.json();if(!res.ok)throw new Error(data.error||'Could not load summary');return data;})
    .then(data=>{if(!controller.signal.aborted)setSummary({...data.report,registration:data.registration});})
    .catch(err=>{if(!controller.signal.aborted)setSummaryError(err instanceof Error?err.message:'Summary unavailable');});
    return()=>controller.abort();
  },[reportMonth,refreshKey]);
  const money=(value:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(value);
  const [transactions,setTransactions]=useState<Transaction[]>([]);
  const [ledgerError,setLedgerError]=useState('');
  const [ledgerLoading,setLedgerLoading]=useState(true);
  const [ledgerHasMore,setLedgerHasMore]=useState(false);
  const [ledgerMoreLoading,setLedgerMoreLoading]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    const token=sessionStorage.getItem('upec_admin_session');
    if(!token){setLedgerError('Staff login required.');setLedgerLoading(false);return;}
    fetch((import.meta.env.VITE_API_URL||'').replace(/\/$/,'')+'/api/staff/finance/payment-ledger',{headers:{Authorization:'Bearer '+token},signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load payments.');return data;})
      .then(data=>{if(!controller.signal.aborted){setTransactions((data.entries||[]).map(mapLedgerEntry));setLedgerHasMore(Boolean(data.hasMore));}})
      .catch(error=>{if(!controller.signal.aborted)setLedgerError(error instanceof Error?error.message:'Unable to load payments.');})
      .finally(()=>{if(!controller.signal.aborted)setLedgerLoading(false);});
    return()=>controller.abort();
  },[refreshKey]);
  const filtered = transactions.filter((t) => {
    if (selectedType !== 'All Types' && t.paymentType !== selectedType) return false;
    if (selectedProgramme !== 'All Programmes' && t.programme !== selectedProgramme) return false;
    if (
      searchFilter &&
      !t.name.toLowerCase().includes(searchFilter.toLowerCase()) &&
      !t.appId.toLowerCase().includes(searchFilter.toLowerCase()) &&
      !t.reference.toLowerCase().includes(searchFilter.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
  const safePage=Math.min(page,pageCount);
  const pageRows=filtered.slice((safePage-1)*pageSize,safePage*pageSize);
  useEffect(()=>{setPage(1);},[selectedType,selectedProgramme,searchFilter,pageSize]);
  const exportLedger=()=>{
    const rows=[['Payment ID','Student account','Invoice ID','Bank transaction reference','Programme','Billing period','Payment type','Amount (NGN)','Date','Status'],
      ...filtered.map(t=>[t.id,t.name,t.appId,t.reference,t.programme,t.billingPeriod,t.paymentType,t.amount,t.date,t.status])];
    const csv=rows.map(row=>row.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='recorded-payments.csv';a.click();URL.revokeObjectURL(url);
  };
  const exportFinanceReport=()=>{
    const monthLabel=reportMonth||'all-periods';
    const rows=[
      ['University Pathway Educational Consult — Finance Report'],
      ['Reporting month',reportMonth||'All available months'],
      [],
      ['Monthly lesson fees by programme'],
      ['Programme','Invoices','Billed (NGN)','Received (NGN)','Outstanding (NGN)'],
      ...(summary?.programmes||[]).map(item=>[item.programmeCode,item.invoices,item.billedNgn,item.paidNgn,Math.max(0,item.billedNgn-item.paidNgn)]),
      ['TOTAL',summary?.invoiceCount||0,summary?.billedNgn||0,summary?.paidNgn||0,summary?.outstandingNgn||0],
      [],
      ['Registration fees by programme'],
      ['Programme','Invoices','Billed (NGN)','Received (NGN)','Outstanding (NGN)'],
      ...(summary?.registration?.programmes||[]).map(item=>[item.programmeCode,item.invoices,item.billedNgn,item.paidNgn,Math.max(0,item.billedNgn-item.paidNgn)]),
      ['TOTAL',summary?.registration?.invoiceCount||0,summary?.registration?.billedNgn||0,summary?.registration?.paidNgn||0,summary?.registration?.outstandingNgn||0],
    ];
    const csv=rows.map(row=>row.map(value=>'"'+String(value??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='finance-report-'+monthLabel+'.csv';a.click();URL.revokeObjectURL(url);
  };
  const loadMoreLedger=async()=>{
    if(ledgerMoreLoading||!ledgerHasMore)return;
    const token=sessionStorage.getItem('upec_admin_session');
    if(!token){setLedgerError('Staff login required.');return;}
    setLedgerMoreLoading(true);setLedgerError('');
    try{
      const response=await fetch((import.meta.env.VITE_API_URL||'').replace(/\/$/,'')+'/api/staff/finance/payment-ledger?offset='+transactions.length,{headers:{Authorization:'Bearer '+token}});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Unable to load more payment records.');
      setTransactions(current=>[...current,...(data.entries||[]).map(mapLedgerEntry)]);
      setLedgerHasMore(Boolean(data.hasMore));
    }catch(error){setLedgerError(error instanceof Error?error.message:'Unable to load more payment records.');}
    finally{setLedgerMoreLoading(false);}
  };
  const getPaymentTypeBadge = (type: Transaction['paymentType']) => {
    switch (type) {
      case 'Registration Fee':
        return <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">Registration Fee</span>;
      case 'Lesson Fee':
        return <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">Lesson Fee</span>;
      case 'Hostel Fee':
        return <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">Hostel Fee</span>;
      case 'Exam Fee':
        return <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">Exam Fee</span>;
      default:
        return <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">Other Fee</span>;
    }
  };

  const getStatusBadge = (status: Transaction['status']) => {
    switch (status) {
      case 'Paid':
        return <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">Paid</span>;
      case 'Pending':
        return <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">Pending</span>;
      case 'Failed':
        return <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">Failed</span>;
    }
  };

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      {activeTab==='Overview'?<div className="min-w-0">
        <h1 className="text-xl font-extrabold tracking-tight text-[#111A43] sm:text-2xl">Finance &amp; Payments</h1>
        <p className="mt-1 text-xs text-slate-500 sm:text-sm">Manage institutional fees, invoices and verified payments.</p>
      </div>:<div className="flex min-w-0 items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex min-w-0 items-start gap-3">
          <button type="button" onClick={()=>setActiveTab('Overview')} aria-label="Back to Finance overview" title="Back to Finance overview" className="mt-0.5 shrink-0 rounded-lg border border-slate-200 bg-white p-2 text-[#111A43] hover:bg-slate-50"><ChevronLeft size={18}/></button>
          <div className="min-w-0"><h1 className="text-xl font-extrabold tracking-tight text-[#111A43] sm:text-2xl">{activeTab}</h1>
          <p className="mt-1 text-xs text-slate-500">{activeTab==='Bank Accounts'?'Manage verified institutional bank transfer destinations.':activeTab==='Fee Catalogue'?'Configure effective-dated programme fees.':activeTab==='Monthly Invoices'?'Issue and manage monthly lesson invoices and verified payments.':activeTab==='Registration Invoices'?'Create and manage registration invoices for approved applications.':activeTab==='Receipt Review'?'Review submitted payment evidence before independently verifying transfers.':activeTab==='Transactions'?'Review recorded payments and export ledger records.':'Review finance performance and programme fee reports.'}</p></div>
        </div>
      </div>}
      {activeTab!=='Overview'&&summary&&<div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {[{label:'Monthly fees billed',value:money(summary.billedNgn),tone:'text-[#111A43]'},{label:'Registration fees billed',value:money(summary.registration?.billedNgn||0),tone:'text-[#111A43]'},{label:'Monthly fees received',value:money(summary.paidNgn),tone:'text-emerald-700'},{label:'Monthly outstanding',value:money(summary.outstandingNgn),tone:'text-amber-700'}].map(metric=><article key={metric.label} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:text-xs">{metric.label}</p><p className={'mt-1 break-words text-sm font-extrabold tabular-nums sm:text-lg '+metric.tone}>{metric.value}</p></article>)}
      </div>}
      {(activeTab==='Overview'||activeTab==='Reports')&&summaryError&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{summaryError}</p>}
      
      {activeTab==='Bank Accounts'&&<BankAccountManager />}
      {activeTab==='Fee Catalogue'&&<FeeRateManager />}
      {activeTab==='Monthly Invoices'&&<InvoiceManager />}
      {activeTab==='Registration Invoices'&&<RegistrationInvoiceManager />}
      {activeTab==='Receipt Review'&&<ReceiptReviewPanel />}
      {activeTab==='Extramural Payments'&&<ServicePaymentReview />}
      
      {activeTab==='Reports'&&<section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="font-bold text-[#111A43]">Financial reports</h2><p className="mt-1 text-xs text-slate-500">Choose a billing month to review monthly lesson invoices and registration invoices separately.</p></div>
        <div className="flex flex-wrap items-end gap-2"><label className="text-xs font-semibold text-slate-700">Reporting month<input type="month" value={reportMonth} onChange={event=>setReportMonth(event.target.value)} className="mt-1 block rounded-lg border border-slate-200 px-3 py-2"/></label><button type="button" onClick={exportFinanceReport} disabled={!summary} className="rounded-lg bg-[#111A43] px-3 py-2.5 text-xs font-bold text-white disabled:opacity-50">Export report CSV</button></div>
      </section>}
      {(activeTab==='Overview'||activeTab==='Reports')&&<>
      {/* 6 KPI Cards */}
      {activeTab==='Overview'&&<div className="grid min-w-0 grid-cols-2 gap-2 min-[420px]:grid-cols-3 sm:gap-3 xl:grid-cols-6">
        <article className="flex min-w-0 flex-col items-start gap-2 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white sm:h-9 sm:w-9 sm:rounded-xl"><CreditCard size={17}/></div>
          <div className="min-w-0 w-full">
            <p className="w-full whitespace-normal break-words text-sm font-extrabold leading-snug tabular-nums text-[#111A43] sm:text-base">{summary?money(summary.billedNgn):'N/A'}</p>
            <p className="mt-1 min-h-[2.5em] w-full break-words text-[10px] font-bold leading-snug text-slate-700 sm:text-xs">Monthly Fees Billed</p>
            <p className="mt-1 hidden w-full break-words text-[10px] font-medium leading-snug text-slate-500 sm:block">Monthly invoices</p>
          </div>
        </article>
        <article className="flex min-w-0 flex-col items-start gap-2 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white sm:h-9 sm:w-9 sm:rounded-xl"><Receipt size={17}/></div>
          <div className="min-w-0 w-full">
            <p className="w-full whitespace-normal break-words text-sm font-extrabold leading-snug tabular-nums text-[#111A43] sm:text-base">{summary?.registration?money(summary.registration.billedNgn):'N/A'}</p>
            <p className="mt-1 min-h-[2.5em] w-full break-words text-[10px] font-bold leading-snug text-slate-700 sm:text-xs">Registration Fees Billed</p>
            <p className="mt-1 hidden w-full break-words text-[10px] font-medium leading-snug text-slate-500 sm:block">Registration invoices</p>
          </div>
        </article>
        <article className="flex min-w-0 flex-col items-start gap-2 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-white sm:h-9 sm:w-9 sm:rounded-xl"><DollarSign size={17}/></div>
          <div className="min-w-0 w-full">
            <p className="w-full whitespace-normal break-words text-sm font-extrabold leading-snug tabular-nums text-[#111A43] sm:text-base">{summary?money(summary.paidNgn):'N/A'}</p>
            <p className="mt-1 min-h-[2.5em] w-full break-words text-[10px] font-bold leading-snug text-slate-700 sm:text-xs">Monthly Fees Received</p>
            <p className="mt-1 hidden w-full break-words text-[10px] font-medium leading-snug text-slate-500 sm:block">Recorded monthly payments</p>
          </div>
        </article>
        <article className="flex min-w-0 flex-col items-start gap-2 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-purple-600 text-white sm:h-9 sm:w-9 sm:rounded-xl"><Calendar size={17}/></div>
          <div className="min-w-0 w-full">
            <p className="w-full whitespace-normal break-words text-sm font-extrabold leading-snug tabular-nums text-[#111A43] sm:text-base">{summary?money(summary.outstandingNgn):'N/A'}</p>
            <p className="mt-1 min-h-[2.5em] w-full break-words text-[10px] font-bold leading-snug text-slate-700 sm:text-xs">Monthly Fees Outstanding</p>
            <p className="mt-1 hidden w-full break-words text-[10px] font-medium leading-snug text-slate-500 sm:block">Monthly invoice balances</p>
          </div>
        </article>
        <article className="flex min-w-0 flex-col items-start gap-2 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-600 text-white sm:h-9 sm:w-9 sm:rounded-xl"><FileText size={17}/></div>
          <div className="min-w-0 w-full">
            <p className="w-full whitespace-normal break-words text-sm font-extrabold leading-snug tabular-nums text-[#111A43] sm:text-base">{summary?summary.unpaid+summary.partial:'N/A'}</p>
            <p className="mt-1 min-h-[2.5em] w-full break-words text-[10px] font-bold leading-snug text-slate-700 sm:text-xs">Unpaid / Partial Invoices</p>
            <p className="mt-1 hidden w-full break-words text-[10px] font-medium leading-snug text-slate-500 sm:block">Monthly invoice statuses</p>
          </div>
        </article>
        <article className="flex min-w-0 flex-col items-start gap-2 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:rounded-2xl sm:p-4">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-600 text-white sm:h-9 sm:w-9 sm:rounded-xl"><TrendingUp size={17}/></div>
          <div className="min-w-0 w-full">
            <p className="w-full whitespace-normal break-words text-sm font-extrabold leading-snug tabular-nums text-[#111A43] sm:text-base">{summary?summary.billedNgn>0?Math.round(summary.paidNgn/summary.billedNgn*100)+'%':'N/A':'N/A'}</p>
            <p className="mt-1 min-h-[2.5em] w-full break-words text-[10px] font-bold leading-snug text-slate-700 sm:text-xs">Monthly Collection Rate</p>
            <p className="mt-1 hidden w-full break-words text-[10px] font-medium leading-snug text-slate-500 sm:block">Monthly billed vs paid</p>
          </div>
        </article>
      </div>}      {activeTab==='Reports'&&<div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="font-bold text-[#111A43]">Monthly lesson fees by programme</h3>
          <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="border-b text-slate-500"><th className="py-2">Programme</th><th className="py-2">Invoices</th><th className="py-2">Billed</th><th className="py-2">Received</th></tr></thead><tbody>
            {(summary?.programmes||[]).map(item=><tr key={item.programmeCode} className="border-b border-slate-100"><td className="py-2 font-semibold">{item.programmeCode}</td><td className="py-2">{item.invoices}</td><td className="py-2">{money(item.billedNgn)}</td><td className="py-2 text-emerald-700">{money(item.paidNgn)}</td></tr>)}
            {!(summary?.programmes||[]).length&&<tr><td colSpan={4} className="py-4 text-slate-500">No monthly invoice totals for this period.</td></tr>}
          </tbody></table></div>
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="font-bold text-[#111A43]">Registration fees by programme</h3>
          <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="border-b text-slate-500"><th className="py-2">Programme</th><th className="py-2">Invoices</th><th className="py-2">Billed</th><th className="py-2">Received</th></tr></thead><tbody>
            {(summary?.registration?.programmes||[]).map(item=><tr key={item.programmeCode} className="border-b border-slate-100"><td className="py-2 font-semibold">{item.programmeCode}</td><td className="py-2">{item.invoices}</td><td className="py-2">{money(item.billedNgn)}</td><td className="py-2 text-emerald-700">{money(item.paidNgn)}</td></tr>)}
            {!(summary?.registration?.programmes||[]).length&&<tr><td colSpan={4} className="py-4 text-slate-500">No registration invoice totals for this period.</td></tr>}
          </tbody></table></div>
        </section>
      </div>}
      
      {activeTab==='Overview'&&<section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"><h2 className="text-lg font-bold text-[#111A43]">Finance workspace</h2><p className="mt-1 text-sm text-slate-600">Follow the finance workflow from left to right: configure the university account, set fees, issue invoices, review receipt evidence, verify recorded transfers, then export reports.</p><div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-2 sm:gap-3 xl:grid-cols-3">{financeTabs.filter(tab=>tab!=='Overview').map(tab=><button key={tab} type="button" onClick={()=>setActiveTab(tab)} className="min-w-0 rounded-xl border border-slate-200 bg-[#F7F8FC] px-3 py-3 text-left text-xs font-semibold text-[#111A43] transition hover:border-[#C62839] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C62839] sm:px-4 sm:py-4 sm:text-sm"><span>{tab}</span>{tab==='Receipt Review'&&pendingReceiptCount>0&&<span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-[#C62839] px-1.5 py-0.5 text-[10px] font-extrabold text-white">{pendingReceiptCount}</span>} <span aria-hidden="true" className="float-right text-[#C62839]">→</span></button>)}</div></section>}
      </>}
      {activeTab==='Transactions'&&<>
      <div className="flex justify-end"><button type="button" onClick={exportLedger} disabled={ledgerLoading||Boolean(ledgerError)||filtered.length===0} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#111A43] disabled:opacity-50">Export loaded filtered payments (CSV)</button></div>
      {/* Search & Filter Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search recorded payment reference or invoice ID"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none"
          />
        </div>

        <div className="flex min-w-0 items-center gap-2 flex-wrap">
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="min-w-0 flex-1 sm:flex-none px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-600 focus:outline-none"
          >
            <option value="All Types">Payment Type: All Types</option>
            <option value="Registration Fee">Registration Fee</option>
            <option value="Lesson Fee">Lesson Fee</option>
          </select>

          <select
            value={selectedProgramme}
            onChange={(e) => setSelectedProgramme(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-600 focus:outline-none"
          >
            <option value="All Programmes">Programme: All Programmes</option>
            <option value="IJMB">IJMB</option>
            <option value="JAMB">JAMB</option>
            <option value="WAEC">WAEC</option>
          </select>


        </div>
      </div>

      {ledgerLoading?<div role="status" aria-label="Loading verified payment records" className="space-y-2 rounded-xl border border-slate-200 bg-white p-3"><div className="h-3 w-1/3 animate-pulse rounded bg-slate-200"/><div className="h-3 w-2/3 animate-pulse rounded bg-slate-100"/></div>:<p role={ledgerError?'alert':'status'} className={ledgerError?'rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800':'rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600'}>{ledgerError||'Showing independently verified payments only. Receipt evidence is reviewed in its own workspace.'}</p>}
      {/* Mid Section: Transactions Table + Fee Structure Card */}
      <div className="grid min-w-0 grid-cols-1 gap-4 items-start">
        {/* Left Column: Transactions Table */}
        <div className="flex min-w-0 min-h-[360px] max-h-[min(68dvh,760px)] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="hidden min-h-0 flex-1 w-full max-w-full overflow-auto overscroll-contain sm:block">
            <table className="w-full min-w-[780px] text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 shadow-[0_1px_0_#e2e8f0]"><tr className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <th className="py-3 px-3 w-8 text-center">#</th>
                  <th className="py-3 px-3">Student account</th>
                  <th className="py-3 px-3">Invoice ID</th>
                  <th className="py-3 px-3">Bank reference</th>
                  <th className="py-3 px-2">Programme / Period</th>
                  <th className="py-3 px-3">Payment Type</th>
                  <th className="py-3 px-3">Amount</th>
                  <th className="py-3 px-2">Date</th>
                  <th className="py-3 px-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledgerLoading&&Array.from({length:6},(_,i)=><tr key={`payment-skeleton-${i}`} aria-label="Loading payment"><td colSpan={9} className="px-3 py-4"><div className="flex animate-pulse items-center gap-4"><div className="h-3 w-6 rounded bg-slate-200"/><div className="h-3 w-1/4 rounded bg-slate-200"/><div className="h-3 w-1/3 rounded bg-slate-100"/><div className="h-3 flex-1 rounded bg-slate-100"/></div></td></tr>)}
                {!ledgerLoading && !ledgerError && pageRows.length === 0 && <tr><td colSpan={9} className="px-4 py-12 text-center"><div className="mx-auto flex max-w-sm flex-col items-center gap-2"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500"><Receipt size={18} /></span><p className="text-sm font-semibold text-[#111A43]">No recorded payments found</p><p className="text-xs text-slate-500">Try changing your search or filters, or review pending receipts in Invoices &amp; Receipts.</p><button type="button" onClick={() => { setSearchFilter(''); setSelectedType('All Types'); setSelectedProgramme('All Programmes'); }} className="mt-1 text-xs font-semibold text-[#C62839] hover:underline">Clear filters</button></div></td></tr>}
                {pageRows.map((t, idx) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 text-center text-slate-400 font-medium">{(safePage-1)*pageSize+idx+1}</td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-600">{t.name}</td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-500">{t.appId}</td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-700">{t.reference}</td>
                    <td className="py-3 px-2"><p className="font-bold text-slate-700">{t.programme}</p><p className="text-[10px] text-slate-500">{t.billingPeriod}</p></td>
                    <td className="py-3 px-3">{getPaymentTypeBadge(t.paymentType)}</td>
                    <td className="py-3 px-3 font-bold text-[#111A43]">{t.amount}</td>
                    <td className="py-3 px-2 text-slate-500 whitespace-nowrap">{t.date}</td>
                    <td className="py-3 px-2">{getStatusBadge(t.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="min-h-0 flex-1 grid gap-3 overflow-y-auto overscroll-contain p-3 sm:hidden">
            {ledgerLoading&&Array.from({length:4},(_,i)=><div key={`payment-card-skeleton-${i}`} className="h-28 animate-pulse rounded-xl bg-slate-100"/>)}
            {!ledgerLoading&&!ledgerError&&pageRows.length===0&&<div className="rounded-xl border border-slate-200 p-4 text-center"><p className="text-sm font-semibold text-[#111A43]">No recorded payments found</p><p className="mt-1 text-xs text-slate-500">Adjust your search or filters to see other payments.</p><button type="button" onClick={()=>{setSearchFilter('');setSelectedType('All Types');setSelectedProgramme('All Programmes');}} className="mt-2 text-xs font-semibold text-[#C62839]">Clear filters</button></div>}
            {pageRows.map((t,idx)=><article key={t.id} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-bold text-[#111A43]">{t.name}</p><p className="mt-1 break-all font-mono text-[10px] text-slate-500">{t.reference}</p></div><p className="shrink-0 text-sm font-extrabold tabular-nums text-[#111A43]">{t.amount}</p></div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]"><span className="font-semibold text-slate-600">{t.programme} · {t.billingPeriod}</span><span>{getPaymentTypeBadge(t.paymentType)}</span><span className="text-slate-500">{t.date}</span>{getStatusBadge(t.status)}</div>
            </article>)}
          </div>

          {ledgerHasMore&&<div className="shrink-0 flex justify-center border-t border-slate-100 p-3"><button type="button" onClick={()=>void loadMoreLedger()} disabled={ledgerMoreLoading} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-[#111A43] disabled:opacity-50">{ledgerMoreLoading?'Loading more payments…':'Load more payment records'}</button></div>}
          <div className="shrink-0 p-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <span>Showing {filtered.length===0?0:(safePage-1)*pageSize+1}–{Math.min(safePage*pageSize,filtered.length)} of {filtered.length} recorded payments loaded from the payment ledger</span>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={safePage===1} onClick={()=>setPage(p=>Math.max(1,p-1))} className="rounded-lg border px-2 py-1 disabled:opacity-40" aria-label="Previous page">Previous</button>
              <span>Page {safePage} of {pageCount}</span>
              <button type="button" disabled={safePage>=pageCount} onClick={()=>setPage(p=>Math.min(pageCount,p+1))} className="rounded-lg border px-2 py-1 disabled:opacity-40" aria-label="Next page">Next</button>
              <select aria-label="Records per page" value={pageSize} onChange={e=>setPageSize(Number(e.target.value))} className="rounded-lg border p-1"><option value={10}>10 per page</option><option value={25}>25 per page</option><option value={50}>50 per page</option></select>
            </div>
          </div>
        </div>

      </div>

      </>}
      {(activeTab==='Transactions'||activeTab==='Reports')&&<>
      {/* Bottom Row: Revenue Trend + Payment Status + Recent Activities */}
      <div className="grid min-w-0 grid-cols-1 lg:grid-cols-7 gap-4 items-start">
        {/* Payment Status */}
        <div className="min-w-0 lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#111A43]">Payment Status</h3>
            <span className="text-[10px] font-medium text-slate-500">{reportMonth ? 'Selected month' : 'All available months'}</span>
          </div>

          <div className="space-y-2 text-xs">
            <p className="text-slate-500">Monthly lesson invoices · all available months</p>
            <p className="text-lg font-bold text-[#111A43]">{summary?money(summary.billedNgn):'—'} billed</p>
            <p className="text-emerald-700">{summary?money(summary.paidNgn):'—'} received</p>
            <p className="text-amber-700">{summary?money(summary.outstandingNgn):'—'} outstanding</p>
            <p className="text-slate-600">{summary?summary.settled:'—'} paid · {summary?summary.partial:'—'} partial · {summary?summary.unpaid:'—'} unpaid · {summary?summary.waived||0:'—'} waived</p>
            <hr className="border-slate-100"/>
            <p className="text-slate-500">Registration invoices · separate ledger</p>
            <p className="font-semibold text-[#111A43]">{summary?.registration?money(summary.registration.billedNgn):'—'} billed</p>
            <p className="text-emerald-700">{summary?.registration?money(summary.registration.paidNgn):'—'} received</p>
            <p className="text-amber-700">{summary?.registration?money(summary.registration.outstandingNgn):'—'} outstanding</p>
          </div>
        </div>

        {/* Recent Activities */}
        <div className="min-w-0 lg:col-span-3 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#111A43]">Recent Activities</h3>
            
          </div>

          <div className="space-y-2 text-xs">
            {transactions.length===0?<p className="text-slate-500">No recorded payment activity available.</p>:transactions.slice(0,5).map(t=><div key={t.id} className="border-b border-slate-100 py-2">
              <p className="font-semibold text-[#111A43]">{t.paymentType} · {t.amount}</p>
              <p className="text-slate-500">{t.appId} · {t.date}</p>
            </div>)}
          </div>
        </div>
      </div>
      </>}
    </div>
  );
}
