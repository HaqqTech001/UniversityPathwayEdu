import React,{useEffect,useMemo,useState} from 'react';
import {getStudentToken} from '../../context/AuthContext';
import {startUpecProcessing} from '../../lib/upecProcessing';
import {ArrowUpRight,CheckCircle2,Clock3,CreditCard,LockKeyhole,RefreshCw,ShieldCheck} from 'lucide-react';

type Invoice={id:string;label:string;type:'registration'|'monthly';amount:number;paid:number};
const base=(import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'');
const money=(value:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2}).format(Number(value||0));

export default function StudentOnlinePayment(){
 const [invoices,setInvoices]=useState<Invoice[]>([]);
 const [selected,setSelected]=useState('');
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const selectedInvoice=useMemo(()=>invoices.find(x=>x.type+':'+x.id===selected),[invoices,selected]);
 const load=async()=>{
  const token=getStudentToken();
  if(!token){setError('Sign in to view invoices.');setLoading(false);return;}
  setLoading(true);setError('');
  try{
   const headers={Authorization:'Bearer '+token};
   const responses=await Promise.all([fetch(base+'/api/student/finance/registration-invoices',{headers}),fetch(base+'/api/student/finance/monthly-fees',{headers})]);
   const data=await Promise.all(responses.map(async response=>{const body=await response.json().catch(()=>({}));if(!response.ok)throw Error(body.error||'Could not load invoices.');return body;}));
   const rows:Invoice[]=[
    ...(data[0].invoices||[]).map((x:any)=>({id:x.id,type:'registration' as const,label:'Registration · '+x.programme_code+' · '+x.academic_session,amount:Number(x.fee_amount_ngn),paid:Number(x.amount_paid_ngn)})),
    ...(data[1].fees||[]).map((x:any)=>({id:x.id,type:'monthly' as const,label:'Monthly programme fee · '+x.programme_code+' · '+x.billing_month,amount:Number(x.amount_due_ngn),paid:Number(x.amount_paid_ngn)}))
   ].filter(x=>Number.isFinite(x.amount)&&Number.isFinite(x.paid)&&x.amount>x.paid);
   setInvoices(rows);setSelected(current=>rows.some(x=>x.type+':'+x.id===current)?current:(rows[0]?rows[0].type+':'+rows[0].id:''));
  }catch(e){setError(e instanceof Error?e.message:'Could not load invoices.');}
  finally{setLoading(false);}
 };
 useEffect(()=>{\n  void load();\n  const paymentState=new URLSearchParams(window.location.search).get('payment');\n  if(paymentState==='cancelled')setNotice('Your checkout was cancelled. No payment has been confirmed. You can try again when ready.');\n  else if(paymentState==='pending')setNotice('Your payment is being checked. Refresh your invoices shortly; do not make a second payment while confirmation is pending.');\n },[]);
 const pay=async()=>{
  const [type,id]=selected.split(':');
  if(!type||!id)return;
  const token=getStudentToken();
  if(!token){setError('Sign in before starting checkout.');return;}
  const processing=startUpecProcessing('Preparing your secure payment checkout…');setBusy(true);setError('');setNotice('');
  try{
   const response=await fetch(base+'/api/student/finance/bachs/checkout',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({invoiceType:type,invoiceId:id})});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(data.error||'Checkout could not be started.');
   if(typeof data.checkoutUrl!=='string'||!data.checkoutUrl.startsWith('https://'))throw Error('The payment provider returned an invalid checkout link.');
   window.location.assign(data.checkoutUrl);
  }catch(e){setError(e instanceof Error?e.message:'Checkout failed.');setBusy(false);processing.end();}
 };
 return <section className="space-y-5" aria-labelledby="online-payment-title">
  <div className="rounded-2xl border border-[#dce5f0] bg-gradient-to-br from-white to-[#f4f6fc] p-5 sm:p-7">
   <div className="flex flex-wrap items-start justify-between gap-4">
    <div className="max-w-2xl"><span className="inline-flex items-center gap-2 rounded-full bg-[#111A43]/[0.06] px-3 py-1 text-[10px] font-bold uppercase tracking-[.16em] text-[#111A43]"><ShieldCheck size={13}/> Secure online payment</span><h2 id="online-payment-title" className="mt-3 text-xl font-black tracking-tight text-[#111A43] sm:text-2xl">Pay your fees online</h2><p className="mt-2 text-sm leading-6 text-slate-600">Select an outstanding invoice and continue to the secure payment page. Available payment methods are shown before you confirm.</p></div>
    <div className="hidden h-14 w-14 items-center justify-center rounded-2xl bg-white text-[#c62839] shadow-sm ring-1 ring-slate-200 sm:flex"><CreditCard size={26}/></div>
   </div>
   <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
    <div className="rounded-xl border border-slate-200 bg-white p-3"><span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Payment channel</span><strong className="mt-1 block text-sm text-[#111A43]">Secure checkout</strong></div>
    <div className="rounded-xl border border-slate-200 bg-white p-3"><span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Currency</span><strong className="mt-1 block text-sm text-[#111A43]">Nigerian Naira (NGN)</strong></div>
    <div className="rounded-xl border border-slate-200 bg-white p-3"><span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Confirmation</span><strong className="mt-1 flex items-center gap-1.5 text-sm text-[#111A43]"><Clock3 size={14} className="text-amber-600"/> Server verified</strong></div>
   </div>
  </div>
  <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(260px,.8fr)]">
   <div className="rounded-2xl border border-[#dce5f0] bg-white p-5 sm:p-6">
    <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-extrabold text-[#111A43]">Choose an invoice</h3><p className="mt-1 text-xs text-slate-500">Only invoices with an outstanding balance are listed.</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-[#111A43] hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={13}/> Refresh</button></div>
    {loading?<div className="mt-5 animate-pulse rounded-xl bg-slate-100 p-8 text-center text-xs text-slate-500">Loading your invoices…</div>:invoices.length===0?<div className="mt-5 rounded-xl border border-dashed border-slate-300 p-7 text-center"><CheckCircle2 size={25} className="mx-auto text-emerald-600"/><p className="mt-2 text-sm font-bold text-[#111A43]">You're all caught up</p><p className="mt-1 text-xs text-slate-500">There are no outstanding invoices available for online payment.</p></div>:<div className="mt-5 space-y-3">{invoices.map(invoice=>{const key=invoice.type+':'+invoice.id;const balance=invoice.amount-invoice.paid;return <label key={key} className={`block cursor-pointer rounded-xl border p-4 transition-colors ${selected===key?'border-[#111A43] bg-[#111A43]/[0.035] ring-1 ring-[#111A43]':'border-slate-200 hover:border-slate-300'}`}><span className="flex items-start gap-3"><input type="radio" name="payment-invoice" value={key} checked={selected===key} onChange={()=>setSelected(key)} className="mt-1 accent-[#111A43]"/><span className="min-w-0 flex-1"><span className="block text-xs font-bold text-[#111A43]">{invoice.label}</span><span className="mt-1 block text-[11px] text-slate-500">Invoice total {money(invoice.amount)} · Paid {money(invoice.paid)}</span></span><strong className="shrink-0 text-sm font-black text-[#c62839]">{money(balance)}</strong></span></label>})}</div>}
    {error&&<p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</p>}
    <button type="button" onClick={pay} disabled={busy||loading||!selectedInvoice} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#111A43] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#1b285d] disabled:cursor-not-allowed disabled:opacity-50">{busy?'Preparing secure checkout…':'Continue to secure checkout'}<ArrowUpRight size={16}/></button>
    {notice&&<p className="mt-3 text-xs text-emerald-700">{notice}</p>}
   </div>
   <aside className="space-y-3">
    <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2 text-[#111A43]"><LockKeyhole size={17}/><h3 className="text-sm font-extrabold">Payment protection</h3></div><p className="mt-2 text-xs leading-5 text-slate-600">Your payment is processed on the provider's hosted checkout page. Do not share your card PIN, OTP or banking password with anyone.</p></div>
    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5"><h3 className="text-xs font-extrabold text-amber-950">When will my invoice update?</h3><p className="mt-2 text-xs leading-5 text-amber-900">Your invoice is updated only after the server receives and verifies the provider's payment notification. Returning from checkout or seeing a browser success page is not proof of payment.</p></div>
   </aside>
  </div>
 </section>;
}
