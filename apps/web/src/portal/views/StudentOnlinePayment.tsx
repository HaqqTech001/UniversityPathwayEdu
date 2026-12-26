import React,{useEffect,useMemo,useState} from 'react';
import {getStudentToken} from '../../context/AuthContext';
import {startUpecProcessing} from '../../lib/upecProcessing';
import {ArrowUpRight,CheckCircle2,Clock3,CreditCard,LockKeyhole,RefreshCw,ShieldCheck,Wallet,ReceiptText,AlertCircle,ArrowRight,Building2} from 'lucide-react';

type Invoice={id:string;label:string;type:'registration'|'monthly';amount:number;paid:number};
type CheckoutAttempt={id:string;invoice_type:'registration'|'monthly';invoice_id:string;reference:string;status:'pending'|'paid'|'failed'|'expired'|'review';amount_ngn:number;created_at:string};
const base=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
const money=(value:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2}).format(Number(value||0));

export default function StudentOnlinePayment(){
 const [invoices,setInvoices]=useState<Invoice[]>([]);
 const [attempts,setAttempts]=useState<CheckoutAttempt[]>([]);
 const [selected,setSelected]=useState('');
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const selectedInvoice=useMemo(()=>invoices.find(x=>x.type+':'+x.id===selected),[invoices,selected]);
 const totalOutstanding=invoices.reduce((sum,x)=>sum+Math.max(0,x.amount-x.paid),0);
 const unresolvedAttempts=useMemo(()=>attempts.filter(attempt=>selectedInvoice&&attempt.invoice_type===selectedInvoice.type&&attempt.invoice_id===selectedInvoice.id&&(attempt.status==='pending'||attempt.status==='review')),[attempts,selectedInvoice]);
 const load=async()=>{
  const token=getStudentToken();
  if(!token){setError('Sign in to view your outstanding invoices.');setLoading(false);return;}
  setLoading(true);setError('');
  try{
   const headers={Authorization:'Bearer '+token};
   const [registrationResponse,monthlyResponse,attemptsResponse]=await Promise.all([
    fetch(base+'/api/student/finance/registration-invoices',{headers}),
    fetch(base+'/api/student/finance/monthly-fees',{headers}),
    fetch(base+'/api/student/finance/bachs/attempts',{headers}).catch(()=>null)
   ]);
   const [registrationData,monthlyData]=await Promise.all([registrationResponse.json().catch(()=>({})),monthlyResponse.json().catch(()=>({}))]);
   if(!registrationResponse.ok||!monthlyResponse.ok)throw Error(registrationData.error||monthlyData.error||'Could not load invoices.');
   const data=[registrationData,monthlyData];
   const rows:Invoice[]=[
    ...(data[0].invoices||[]).map((x:any)=>({id:x.id,type:'registration' as const,label:x.programme_code+' · '+x.academic_session,amount:Number(x.fee_amount_ngn),paid:Number(x.amount_paid_ngn)})),
    ...(data[1].fees||[]).map((x:any)=>({id:x.id,type:'monthly' as const,label:x.programme_code+' · '+x.billing_month,amount:Number(x.amount_due_ngn),paid:Number(x.amount_paid_ngn)}))
   ].filter(x=>Number.isFinite(x.amount)&&Number.isFinite(x.paid)&&x.amount>x.paid);
   setInvoices(rows);
   if(attemptsResponse?.ok){const attemptData=await attemptsResponse.json().catch(()=>({}));setAttempts(Array.isArray(attemptData.attempts)?attemptData.attempts:[]);}else setAttempts([]);setSelected(current=>rows.some(x=>x.type+':'+x.id===current)?current:(rows[0]?rows[0].type+':'+rows[0].id:''));
  }catch(e){setError(e instanceof Error?e.message:'Could not load invoices.');}
  finally{setLoading(false);}
 };
 useEffect(()=>{
  void load();
  const paymentState=new URLSearchParams(window.location.search).get('payment');
  if(paymentState==='cancelled')setNotice('Checkout was cancelled. No payment has been confirmed.');
  else if(paymentState==='pending')setNotice('Your payment is being checked. Please wait for confirmation before trying again.');
 },[]);
 const pay=async()=>{
  const [type,id]=selected.split(':');
  if(!type||!id||unresolvedAttempts.length)return;
  const token=getStudentToken();
  if(!token){setError('Sign in before starting checkout.');return;}
  const processing=startUpecProcessing('Preparing your secure payment checkout…');setBusy(true);setError('');setNotice('');
  try{
   const response=await fetch(base+'/api/student/finance/bachs/checkout',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({invoiceType:type,invoiceId:id})});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(data.error||'Online checkout is temporarily unavailable. You can use bank transfer instead.');
   if(typeof data.checkoutUrl!=='string'||!data.checkoutUrl.startsWith('https://'))throw Error('The payment provider returned an invalid checkout link.');
   window.location.assign(data.checkoutUrl);
  }catch(e){setError(e instanceof Error?e.message:'Checkout failed.');setBusy(false);processing.end();}
 };
 const selectedBalance=selectedInvoice?Math.max(0,selectedInvoice.amount-selectedInvoice.paid):0;
 return <section className="min-w-0 space-y-5" aria-labelledby="online-payment-title">
  <div className="relative isolate overflow-hidden rounded-[26px] bg-[#111A43] text-white shadow-[0_20px_55px_rgba(17,26,67,.18)]">
   <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-28 h-80 w-80 rounded-full border border-white/[.08] bg-white/[.025]"/>
   <div aria-hidden="true" className="pointer-events-none absolute -bottom-36 right-1/4 h-72 w-72 rounded-full border border-[#D5A75B]/20"/>
   <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-[1fr_auto] lg:items-end">
    <div className="max-w-2xl"><span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[.08] px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[.17em] text-[#F1D18E]"><ShieldCheck size={13}/> Secure payment centre</span><h2 id="online-payment-title" className="mt-4 text-2xl font-black tracking-tight sm:text-3xl">Pay online, with confidence.</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/65">Choose an outstanding University Pathway invoice. You'll complete payment on the provider's secure hosted checkout.</p></div>
    <div className="min-w-[190px] rounded-2xl border border-white/15 bg-white/[.08] p-4 backdrop-blur-sm"><div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-white/60"><Wallet size={14}/> Outstanding online invoices</div><p className="mt-2 text-2xl font-black tabular-nums">{loading?'—':money(totalOutstanding)}</p><p className="mt-1 text-[11px] text-white/50">{loading?'Updating balances':invoices.length+' invoice'+(invoices.length===1?'':'s')+' available'}</p></div>
   </div>
   <div className="relative grid grid-cols-3 border-t border-white/10 bg-black/10">
    <div className="p-3 sm:px-5"><div className="flex items-center gap-1.5 text-[10px] font-bold text-white/55"><LockKeyhole size={12}/> Protected checkout</div><p className="mt-1 text-xs font-bold text-white">Hosted payment</p></div>
    <div className="border-x border-white/10 p-3 sm:px-5"><div className="flex items-center gap-1.5 text-[10px] font-bold text-white/55"><CreditCard size={12}/> Currency</div><p className="mt-1 text-xs font-bold text-white">Nigerian Naira</p></div>
    <div className="p-3 sm:px-5"><div className="flex items-center gap-1.5 text-[10px] font-bold text-white/55"><CheckCircle2 size={12}/> Confirmation</div><p className="mt-1 text-xs font-bold text-white">Server verified</p></div>
   </div>
  </div>
  {unresolvedAttempts.length>0&&<div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-amber-700"><Clock3 size={17}/></span><div className="min-w-0"><h3 className="text-sm font-extrabold text-amber-950">An earlier online payment is still unresolved</h3><p className="mt-1 text-xs leading-5 text-amber-900">A new checkout is paused to protect you from duplicate charges. Wait for provider confirmation or Accounts review before paying this invoice again.</p><div className="mt-3 space-y-2">{unresolvedAttempts.map(attempt=><div key={attempt.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white/80 px-3 py-2"><span className="font-mono text-[10px] font-bold text-amber-950">{attempt.reference}</span><span className="text-[10px] font-bold text-amber-800">{attempt.status==='review'?'Needs Accounts review':'Awaiting confirmation'}</span></div>)}</div><p className="mt-2 text-[10px] text-amber-800">You can review the attempt under Payment History.</p></div></div>}
  {notice&&<div role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900"><Clock3 size={15} className="mt-0.5 shrink-0"/>{notice}</div>}
  <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,.65fr)]">
   <div className="min-w-0 rounded-[22px] border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><span className="text-[10px] font-extrabold uppercase tracking-[.16em] text-[#C62839]">Step 01 · Select invoice</span><h3 className="mt-1 text-lg font-black text-[#111A43]">What would you like to pay?</h3><p className="mt-1 text-xs text-slate-500">Select an invoice to review its balance before continuing.</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-[#111A43] transition hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={13} className={loading?'animate-spin':''}/> Refresh</button></div>
    {loading?<div className="mt-5 space-y-3" aria-label="Loading invoices">{[1,2,3].map(n=><div key={n} className="animate-pulse rounded-2xl border border-slate-100 p-4"><div className="h-3 w-28 rounded bg-slate-100"/><div className="mt-3 h-5 w-48 rounded bg-slate-100"/><div className="mt-3 h-3 w-32 rounded bg-slate-100"/></div>)}</div>:error&&!invoices.length?<div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{error}</div>:invoices.length===0?<div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-[#F7F8FC] px-5 py-10 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-700"><CheckCircle2 size={24}/></span><h4 className="mt-3 text-sm font-extrabold text-[#111A43]">You're all caught up</h4><p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-slate-500">There are no outstanding registration or monthly invoices available for online payment.</p></div>:<div className="mt-5 space-y-3">{invoices.map(invoice=>{const key=invoice.type+':'+invoice.id;const balance=Math.max(0,invoice.amount-invoice.paid);const active=selected===key;const registration=invoice.type==='registration';return <button key={key} type="button" onClick={()=>setSelected(key)} aria-pressed={active} className={'group w-full rounded-2xl border p-4 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C62839] '+(active?'border-[#111A43] bg-[#F5F6FB] shadow-[0_8px_24px_rgba(17,26,67,.09)] ring-1 ring-[#111A43]':'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm')}><span className="flex items-start gap-3"><span className={'grid h-11 w-11 shrink-0 place-items-center rounded-xl '+(registration?'bg-[#111A43]/[.07] text-[#111A43]':'bg-[#C62839]/[.07] text-[#C62839]')}>{registration?<Building2 size={19}/>:<ReceiptText size={19}/>}</span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className="text-sm font-extrabold text-[#111A43]">{registration?'Registration fee':'Monthly programme fee'}</span><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-500">{registration?'Programme':'Monthly'}</span></span><span className="mt-1 block break-words text-xs text-slate-500">{invoice.label}</span><span className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-400"><span>Invoice {money(invoice.amount)}</span><span>Paid {money(invoice.paid)}</span></span></span><span className="shrink-0 text-right"><span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">Balance</span><strong className="mt-1 block text-sm font-black tabular-nums text-[#C62839]">{money(balance)}</strong><span className={'mt-2 inline-flex h-5 w-5 items-center justify-center rounded-full border '+(active?'border-[#111A43] bg-[#111A43] text-white':'border-slate-300 text-transparent')}><CheckCircle2 size={13}/></span></span></span></button>})}</div>}
   </div>
   <aside className="min-w-0 space-y-4">
    <div className="overflow-hidden rounded-[22px] border border-[#dce5f0] bg-white shadow-sm">
     <div className="border-b border-slate-100 p-5"><span className="text-[10px] font-extrabold uppercase tracking-[.16em] text-[#C62839]">Step 02 · Review payment</span><h3 className="mt-1 text-base font-black text-[#111A43]">Payment summary</h3></div>
     <div className="p-5">{selectedInvoice?<><div className="rounded-xl bg-[#F7F8FC] p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Selected invoice</p><p className="mt-1 text-sm font-extrabold text-[#111A43]">{selectedInvoice.type==='registration'?'Registration fee':'Monthly programme fee'}</p><p className="mt-1 break-words text-xs text-slate-500">{selectedInvoice.label}</p></div><div className="mt-4 space-y-3 text-xs"><div className="flex justify-between gap-3 text-slate-500"><span>Invoice amount</span><span className="font-semibold text-[#111A43]">{money(selectedInvoice.amount)}</span></div><div className="flex justify-between gap-3 text-slate-500"><span>Previously paid</span><span className="font-semibold text-emerald-700">{money(selectedInvoice.paid)}</span></div><div className="border-t border-dashed border-slate-200 pt-3"><div className="flex items-end justify-between gap-3"><span className="font-bold text-[#111A43]">Amount due now</span><strong className="text-xl font-black tabular-nums text-[#C62839]">{money(selectedBalance)}</strong></div></div></div><button type="button" onClick={pay} disabled={busy||loading||!selectedInvoice||selectedBalance<=0||unresolvedAttempts.length>0} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#111A43] px-4 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-[#111A43]/15 transition hover:bg-[#202e63] disabled:cursor-not-allowed disabled:opacity-50">{busy?'Preparing checkout…':unresolvedAttempts.length?'Payment already in progress':'Continue to secure checkout'}<ArrowUpRight size={16}/></button><p className="mt-3 text-center text-[10px] leading-4 text-slate-400">{unresolvedAttempts.length?'Check Payment History or contact Accounts before retrying this invoice.':"You'll be redirected to the payment provider to complete your transaction."}</p></>:<div className="py-5 text-center"><span className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-slate-100 text-slate-400"><CreditCard size={20}/></span><p className="mt-3 text-xs font-bold text-slate-600">Select an invoice to see the payment breakdown.</p></div>}{error&&invoices.length>0&&<p role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-5 text-rose-700"><AlertCircle size={14} className="mt-0.5 shrink-0"/>{error}</p>}</div>
    </div>
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4"><div className="flex items-center gap-2 text-emerald-900"><ShieldCheck size={17}/><h4 className="text-xs font-extrabold">Your payment is protected</h4></div><p className="mt-2 text-[11px] leading-5 text-emerald-900/80">University Pathway never asks for your card PIN, OTP or banking password. Complete payment only on the secure provider page.</p></div>
    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4"><div className="flex items-center gap-2 text-amber-950"><Clock3 size={16}/><h4 className="text-xs font-extrabold">When will my balance update?</h4></div><p className="mt-2 text-[11px] leading-5 text-amber-900/80">Your balance changes only after our server verifies the payment notification. A browser redirect alone does not confirm payment.</p></div>
    <button type="button" onClick={()=>window.dispatchEvent(new CustomEvent('upec:finance-navigate',{detail:{tab:'channels'}}))} className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-left text-xs font-bold text-[#111A43] transition hover:border-[#111A43]/30 hover:bg-[#F7F8FC]"><span className="flex items-center gap-2"><Building2 size={16} className="text-[#C62839]"/> Prefer a bank transfer?</span><ArrowRight size={15}/></button>
   </aside>
  </div>
 </section>;
}
