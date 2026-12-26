import {useEffect,useMemo,useState} from 'react';
import {getStudentToken} from '../context/AuthContext';
import {CheckCircle2,Clock3,Search,RefreshCw,ReceiptText,AlertCircle} from 'lucide-react';

type Payment={id:string;type:'monthly'|'registration';programme_code:string;period:string;amount_ngn:number;reference:string;recorded_at:string};
type CheckoutAttempt={id:string;invoice_type:'registration'|'monthly';invoice_id:string;amount_ngn:number;currency:string;reference:string;status:'pending'|'paid'|'failed'|'expired'|'review';provider_payment_id:string|null;created_at:string;updated_at:string};
type PendingReceipt={id:string;type:'registration'|'monthly'|'application';status:string;programme_code:string;period:string;invoiceAmount:number|null;verifiedPaid:number|null;outstanding:number|null;created_at:string;rejectionReason?:string|null};
type ApplicationReceipt={id:string;review_status:string;amount_ngn:number|null;created_at:string};
const money=(n:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2}).format(Number(n||0));
const dateLabel=(value:string)=>{const date=new Date(value);return Number.isNaN(date.getTime())?'Date unavailable':date.toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'});};

export default function StudentPaymentHistory(){
 const [payments,setPayments]=useState<Payment[]>([]);
 const [pending,setPending]=useState<PendingReceipt[]>([]);
 const [checkouts,setCheckouts]=useState<CheckoutAttempt[]>([]);
 const [error,setError]=useState('');
 const [loading,setLoading]=useState(true);
 const [search,setSearch]=useState('');
 const [filter,setFilter]=useState<'all'|'verified'|'pending'|'rejected'|'failed'>('all');
 const load=async()=>{
  setLoading(true);setError('');
  try{
   const token=getStudentToken();if(!token)throw Error('Sign in to view payment history.');
   const base=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'')+'/api/student';
   const get=async(path:string)=>{const response=await fetch(base+path,{headers:{Authorization:'Bearer '+token}});const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'Unable to retrieve payment records.');return data;};
   const [ledger,registrationInvoices,monthlyFees,registrationReceipts,monthlyReceipts,applicationReceipts,applicationFee,checkoutAttempts]=await Promise.all([
    get('/finance/payments'),get('/finance/registration-invoices'),get('/finance/monthly-fees'),get('/finance/registration-receipts'),get('/finance/monthly-receipts'),get('/application-payment/receipts'),get('/application-payment/fee').catch(()=>({fee:null})),get('/finance/bachs/attempts').catch(()=>({attempts:[]}))
   ]);
   setPayments((ledger.payments||[]).filter((p:Payment)=>Number(p.amount_ngn)>0).sort((a:Payment,b:Payment)=>Date.parse(b.recorded_at)-Date.parse(a.recorded_at)));
   setCheckouts((checkoutAttempts.attempts||[]).filter((a:CheckoutAttempt)=>a.status!=='paid'));
   const fees=monthlyFees.fees||[];
   const registrationItems=(registrationReceipts.receipts||[]).map((r:any)=>{
    const invoice=(registrationInvoices.invoices||[]).find((f:any)=>f.id===r.invoice_id);
    const charge=Number(invoice?.fee_amount_ngn||0),paid=Number(invoice?.amount_paid_ngn||0);
    const status=r.review_status==='approved'?'verified':r.review_status;
    return {id:r.id,type:'registration' as const,status,programme_code:invoice?.programme_code||'Registration',period:invoice?.academic_session||'Registration fee',invoiceAmount:charge,verifiedPaid:paid,outstanding:Math.max(0,charge-paid),created_at:r.created_at,rejectionReason:r.rejection_reason||null};
   });
   const monthlyItems=(monthlyReceipts.receipts||[]).map((r:any)=>{
    const fee=fees.find((f:any)=>f.id===r.monthly_fee_id);
    const charge=Number(fee?.amount_due_ngn||0),paid=Number(fee?.amount_paid_ngn||0);
    return {id:r.id,type:'monthly' as const,status:r.review_status==='approved'?'verified':r.review_status,programme_code:fee?.programme_code||'Monthly lesson',period:fee?.billing_month||'Monthly fee',invoiceAmount:charge,verifiedPaid:paid,outstanding:Math.max(0,charge-paid),created_at:r.created_at,rejectionReason:r.rejection_reason||null};
   });
   const appItems=(applicationReceipts.receipts||[]).map((r:ApplicationReceipt)=>{const appCharge=Number(r.amount_ngn||0);const hasSnapshot=appCharge>0;const status=r.review_status==='approved'?'verified':r.review_status;return {id:r.id,type:'application' as const,status,programme_code:'Application',period:'Application fee',invoiceAmount:hasSnapshot?appCharge:null,verifiedPaid:status==='verified'&&hasSnapshot?appCharge:null,outstanding:hasSnapshot?(status==='verified'?0:appCharge):null,created_at:r.created_at};});
   setPending([...registrationItems,...monthlyItems,...appItems].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)));
  }catch(e){setError(e instanceof Error?e.message:'Could not load payments.');}
  finally{setLoading(false);}
 };
 useEffect(()=>{void load();},[]);
 const verifiedTotal=payments.reduce((sum,p)=>sum+Number(p.amount_ngn||0),0);
 const pendingCount=pending.filter(p=>p.status==='pending').length;
 const rejectedCount=pending.filter(p=>p.status==='rejected').length;
 const checkoutPendingCount=checkouts.filter(a=>a.status==='pending'||a.status==='review').length;
 const visiblePayments=useMemo(()=>payments.filter(p=>(filter==='all'||filter==='verified')&&[p.programme_code,p.period,p.reference,p.type].join(' ').toLowerCase().includes(search.toLowerCase())),[payments,filter,search]);
 const visibleCheckouts=useMemo(()=>checkouts.filter(a=>{
  const status=a.status==='review'?'pending':a.status==='expired'?'failed':a.status;
  return (filter==='all'||filter===status)&&[a.reference,a.invoice_type,a.status,a.provider_payment_id||''].join(' ').toLowerCase().includes(search.toLowerCase());
 }),[checkouts,filter,search]);
 const visibleReceipts=useMemo(()=>pending.filter(p=>{
  const status=p.status==='verified'?'verified':p.status==='rejected'?'rejected':'pending';
  return (filter==='all'||filter===status)&&[p.programme_code,p.period,p.id,p.status].join(' ').toLowerCase().includes(search.toLowerCase());
 }),[pending,filter,search]);
 return <section className="min-w-0 space-y-5" aria-labelledby="payment-history-heading">
  <div className="overflow-hidden rounded-2xl border border-[#dce5f0] bg-gradient-to-br from-white via-white to-[#f3f5fb]">
   <div className="flex flex-wrap items-start justify-between gap-3 p-5 sm:p-6">
    <div><span className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#C62839]">Your finance activity</span><h2 id="payment-history-heading" className="mt-1 text-xl font-black tracking-tight text-[#111A43] sm:text-2xl">Payment history</h2><p className="mt-1 max-w-xl text-xs leading-5 text-slate-500">One place to review payments recorded by Finance and receipts you have submitted for review.</p></div>
    <button type="button" disabled={loading} onClick={()=>void load()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-[#111A43] shadow-sm hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={14} className={loading?'animate-spin':''}/> Refresh records</button>
   </div>
   <div className="grid grid-cols-1 gap-px border-t border-slate-200 bg-slate-200 sm:grid-cols-3">
    <div className="bg-white p-4 sm:p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Verified payments</p><p className="mt-1 text-xl font-black tabular-nums text-[#111A43]">{payments.length}</p><p className="mt-1 text-[11px] text-slate-500">Finance ledger entries</p></div>
    <div className="bg-white p-4 sm:p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total recorded</p><p className="mt-1 break-words text-lg font-black tabular-nums text-emerald-700">{money(verifiedTotal)}</p><p className="mt-1 text-[11px] text-slate-500">Verified amounts only</p></div>
    <div className="bg-white p-4 sm:p-5"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Awaiting review</p><p className="mt-1 text-xl font-black tabular-nums text-amber-700">{pendingCount}</p><p className="mt-1 text-[11px] text-slate-500">{rejectedCount} rejected · {checkoutPendingCount} online checkout{checkoutPendingCount===1?'':'s'} awaiting confirmation</p></div>
   </div>
  </div>
  <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
   <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
    <label className="relative min-w-0 flex-1"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search reference, programme or period…" className="w-full rounded-xl border border-slate-200 bg-[#F7F8FC] py-3 pl-9 pr-3 text-sm outline-none transition focus:border-[#111A43] focus:ring-2 focus:ring-[#111A43]/10"/></label>
    <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1" aria-label="Filter payment history">{(['all','verified','pending','rejected','failed'] as const).map(item=><button key={item} type="button" onClick={()=>setFilter(item)} className={'shrink-0 rounded-lg px-3 py-2 text-[11px] font-bold capitalize transition '+(filter===item?'bg-white text-[#111A43] shadow-sm':'text-slate-500 hover:text-[#111A43]')}>{item==='all'?'All activity':item}</button>)}</div>
   </div>
  </div>
  {error&&<p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700" role="alert">{error}</p>}
  {loading?<div className="space-y-3" aria-label="Loading payment history">{[1,2,3].map(n=><div key={n} className="animate-pulse rounded-2xl border border-slate-200 bg-white p-5"><div className="h-3 w-32 rounded bg-slate-100"/><div className="mt-3 h-5 w-48 rounded bg-slate-100"/><div className="mt-3 h-3 w-24 rounded bg-slate-100"/></div>)}</div>:<>
   {visibleReceipts.length>0&&<section className="space-y-3" aria-labelledby="submitted-receipts-heading"><div className="flex items-end justify-between gap-3"><div><h3 id="submitted-receipts-heading" className="text-base font-extrabold text-[#111A43]">Submitted receipts</h3><p className="mt-1 text-xs text-slate-500">A submission is not a confirmed payment. Your balance changes only after Finance verification.</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-bold text-slate-600">{visibleReceipts.length} record{visibleReceipts.length===1?'':'s'}</span></div>
    {visibleReceipts.map(p=>{const rejected=p.status==='rejected',verified=p.status==='verified';return <article key={p.type+':'+p.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-3"><span className={'grid h-10 w-10 shrink-0 place-items-center rounded-xl '+(rejected?'bg-rose-50 text-rose-700':verified?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700')}>{rejected?<AlertCircle size={18}/>:verified?<CheckCircle2 size={18}/>:<Clock3 size={18}/>}</span><div className="min-w-0"><p className="text-sm font-extrabold text-[#111A43]">{p.type==='application'?'Application fee':p.type==='registration'?'Registration fee':'Monthly lesson fee'}</p><p className="mt-1 break-words text-xs text-slate-500">{p.programme_code} · {p.period}</p><p className="mt-1 text-[11px] text-slate-400">Submitted {dateLabel(p.created_at)}</p></div></div><span className={'rounded-full px-3 py-1.5 text-[10px] font-bold capitalize '+(rejected?'bg-rose-50 text-rose-700':verified?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-800')}>{String(p.status).replaceAll('_',' ')}</span></div><div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#F7F8FC] p-3 sm:grid-cols-3"><div><p className="text-[10px] font-bold uppercase text-slate-400">Invoice amount</p><p className="mt-1 text-sm font-bold text-[#111A43]">{p.invoiceAmount===null?'Historical amount unavailable':money(p.invoiceAmount)}</p></div><div><p className="text-[10px] font-bold uppercase text-slate-400">Verified paid</p><p className="mt-1 text-sm font-bold text-emerald-700">{p.verifiedPaid===null?'Historical amount unavailable':money(p.verifiedPaid)}</p></div><div className="col-span-2 border-t border-slate-200 pt-2 sm:col-span-1 sm:border-0 sm:pt-0"><p className="text-[10px] font-bold uppercase text-slate-400">Outstanding</p><p className="mt-1 text-sm font-extrabold text-[#C62839]">{p.outstanding===null?'—':money(p.outstanding)}</p></div></div>{rejected&&p.rejectionReason&&<div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3"><p className="text-[10px] font-extrabold uppercase tracking-wider text-rose-700">Reason for rejection</p><p className="mt-1 text-xs leading-5 text-rose-800">{p.rejectionReason}</p></div>}<p className="mt-3 break-all text-[10px] text-slate-400">Submission reference: {p.id}</p></article>})}
   </section>}
   {visibleCheckouts.length>0&&<section className="space-y-3" aria-labelledby="online-checkouts-heading"><div className="flex items-end justify-between gap-3"><div><h3 id="online-checkouts-heading" className="text-base font-extrabold text-[#111A43]">Online checkout activity</h3><p className="mt-1 text-xs text-slate-500">Gateway attempts are shown separately from confirmed ledger payments.</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-bold text-slate-600">{visibleCheckouts.length} attempt{visibleCheckouts.length===1?'':'s'}</span></div>
    {visibleCheckouts.map(a=>{const review=a.status==='review',failed=a.status==='failed'||a.status==='expired';return <article key={a.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-3"><span className={'grid h-10 w-10 shrink-0 place-items-center rounded-xl '+(review?'bg-rose-50 text-rose-700':failed?'bg-slate-100 text-slate-600':'bg-amber-50 text-amber-700')}>{review||failed?<AlertCircle size={18}/>:<Clock3 size={18}/>}</span><div className="min-w-0"><p className="text-sm font-extrabold text-[#111A43]">{a.invoice_type==='registration'?'Registration invoice':'Monthly tuition invoice'}</p><p className="mt-1 break-all font-mono text-xs text-slate-500">{a.reference}</p><p className="mt-1 text-[11px] text-slate-400">Started {dateLabel(a.created_at)}</p></div></div><span className={'rounded-full px-3 py-1.5 text-[10px] font-bold capitalize '+(review?'bg-rose-50 text-rose-700':failed?'bg-slate-100 text-slate-700':'bg-amber-50 text-amber-800')}>{review?'Finance review required':String(a.status).replaceAll('_',' ')}</span></div><div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F7F8FC] p-3"><span className="text-[10px] font-bold uppercase text-slate-400">Checkout amount</span><span className="text-sm font-black tabular-nums text-[#111A43]">{money(a.amount_ngn)}</span></div>{review&&<p className="mt-2 text-xs leading-5 text-rose-700">The provider response needs Finance review. This attempt has not been counted as a confirmed payment.</p>}{a.status==='pending'&&<p className="mt-2 text-xs leading-5 text-amber-700">Awaiting provider confirmation. Do not pay again until this attempt has been checked.</p>}</article>})}
   </section>}
   {visiblePayments.length>0&&<section className="space-y-3" aria-labelledby="verified-payments-heading"><div className="flex items-end justify-between gap-3"><div><h3 id="verified-payments-heading" className="text-base font-extrabold text-[#111A43]">Verified payments</h3><p className="mt-1 text-xs text-slate-500">Official ledger entries confirmed by the Finance Office.</p></div><span className="rounded-full bg-emerald-50 px-3 py-1 text-[10px] font-bold text-emerald-700">{visiblePayments.length} payment{visiblePayments.length===1?'':'s'}</span></div>
    {visiblePayments.map(p=><article key={p.type+':'+p.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300 sm:p-5"><div className="flex min-w-0 flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><ReceiptText size={18}/></span><div className="min-w-0"><p className="text-sm font-extrabold text-[#111A43]">{p.type==='registration'?'Registration fee':'Monthly lesson fee'}</p><p className="mt-1 break-words text-xs text-slate-500">{p.programme_code} · {p.period}</p></div></div><div className="shrink-0 text-right"><p className="text-sm font-black tabular-nums text-[#111A43]">{money(p.amount_ngn)}</p><span className="mt-1 inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">Verified</span></div></div><div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500"><span>{dateLabel(p.recorded_at)}</span><span className="min-w-0 max-w-full truncate font-mono" title={p.reference}>Ref: {p.reference||'—'}</span></div></article>)}
   </section>}
   {!visibleReceipts.length&&!visiblePayments.length&&!visibleCheckouts.length&&<div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#F7F8FC] text-slate-400"><ReceiptText size={22}/></span><p className="mt-3 text-sm font-bold text-[#111A43]">{search||filter!=='all'?'No matching payment activity':'No payment activity yet'}</p><p className="mt-1 text-xs text-slate-500">{search||filter!=='all'?'Try another search term or filter.':'Your submitted receipts and verified payments will appear here.'}</p></div>}
  </>}
 </section>;
}
