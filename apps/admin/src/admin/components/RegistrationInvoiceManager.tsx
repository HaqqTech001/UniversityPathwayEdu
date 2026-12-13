import { startUpecProcessing } from '../../utils/upecProcessing';
import React,{useEffect,useState} from 'react';
import FinanceActionModal from './FinanceActionModal';
type Application={id:string;reference_number:string;programme:string;academic_session:string;status:string;account_id:string};
type Invoice={id:string;student_account_id:string;student_name?:string|null;student_email?:string|null;programme_code:string;academic_session:string;fee_amount_ngn:number;amount_paid_ngn:number;status:string};
const base=(import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'')+'/api/staff/finance';
const headers=()=>({Authorization:'Bearer '+sessionStorage.getItem('upec_admin_session')});
async function json(response:Response){const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed.');return data;}
const money=(n:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(n);
export default function RegistrationInvoiceManager(){
  const [invoices,setInvoices]=useState<Invoice[]>([]);
  const [query,setQuery]=useState('');
  const [results,setResults]=useState<Application[]>([]);
  const [selected,setSelected]=useState('');
  const [paymentId,setPaymentId]=useState('');
  const [amount,setAmount]=useState('');
  const [reference,setReference]=useState('');
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [reload,setReload]=useState(0);
  const [hasMore,setHasMore]=useState(false);
  const [loadingMore,setLoadingMore]=useState(false);
  const [createOpen,setCreateOpen]=useState(false);
  const [paymentOpen,setPaymentOpen]=useState(false);
  useEffect(()=>{const refresh=()=>setReload(value=>value+1);window.addEventListener('upec-admin-refresh-active-module',refresh);return()=>window.removeEventListener('upec-admin-refresh-active-module',refresh);},[]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);
    (async()=>{try{const data=await json(await fetch(base+'/registration-invoices?limit=100&offset=0',{headers:headers(),signal:controller.signal}));if(!controller.signal.aborted){setInvoices(data.invoices||[]);setHasMore(Boolean(data.hasMore));}}
      catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Unable to load invoices.');}
      finally{if(!controller.signal.aborted)setLoading(false);}})();
    return()=>controller.abort();
  },[reload]);
  const loadMore=async()=>{
    if(loadingMore||!hasMore)return;
    setLoadingMore(true);setError('');
    try{
      const data=await json(await fetch(base+'/registration-invoices?limit=100&offset='+invoices.length,{headers:headers()}));
      setInvoices(current=>{const seen=new Set(current.map(row=>row.id));return [...current,...(data.invoices||[]).filter((row:Invoice)=>!seen.has(row.id))];});
      setHasMore(Boolean(data.hasMore));
    }catch(e){setError(e instanceof Error?e.message:'Unable to load more registration invoices.');}
    finally{setLoadingMore(false);}
  };
  const search=async(event:React.FormEvent)=>{
    event.preventDefault();setError('');setResults([]);setSelected('');
    if(query.trim().length<3){setError('Enter at least three characters of the application reference.');return;}
    setBusy(true);
    try{const data=await json(await fetch(base+'/application-search?q='+encodeURIComponent(query.trim()),{headers:headers()}));setResults(data.applications||[]);}
    catch(e){setError(e instanceof Error?e.message:'Search failed.');}
    finally{setBusy(false);}
  };
  const create=async()=>{
    if(!selected||busy)return;

    const processing=startUpecProcessing('Creating the student registration invoice…');setBusy(true);setError('');setNotice('');
    try{await json(await fetch(base+'/registration-invoices',{method:'POST',headers:{...headers(),'Content-Type':'application/json'},body:JSON.stringify({applicationId:selected})}));
      setNotice('Registration invoice created.');setReload(n=>n+1);setSelected('');setCreateOpen(false);}
    catch(e){setError(e instanceof Error?e.message:'Invoice creation failed.');}
    finally{setBusy(false);processing.end();}
  };
  const post=async(event:React.FormEvent)=>{
    event.preventDefault();
    const amountNgn=Number(amount);
    if(!Number.isFinite(amountNgn)||amountNgn<=0||reference.trim().length<5){setError('Enter a valid amount and bank reference.');return;}

    const processing=startUpecProcessing('Recording the independently verified registration payment…');setBusy(true);setError('');setNotice('');
    try{await json(await fetch(base+'/registration-invoices/'+encodeURIComponent(paymentId)+'/payments',{method:'POST',headers:{...headers(),'Content-Type':'application/json'},body:JSON.stringify({amountNgn,reference:reference.trim()})}));
      setNotice('Verified registration payment recorded.');setPaymentId('');setAmount('');setReference('');setPaymentOpen(false);setReload(n=>n+1);}
    catch(e){setError(e instanceof Error?e.message:'Payment recording failed.');}
    finally{setBusy(false);}
  };
  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <h2 className="text-lg font-bold text-[#111A43]">Registration invoices</h2>
    <p className="text-xs text-slate-500">Search submitted applications by reference, create a programme registration invoice, and record independently verified bank payments.</p>
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-end"><form onSubmit={search} className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-end"><label className="min-w-0 flex-1 text-xs font-semibold">Application reference<input value={query} onChange={e=>setQuery(e.target.value)} minLength={3} maxLength={100} required className="mt-1 block w-full rounded-xl border p-3 text-sm" placeholder="Search application reference"/></label><button disabled={busy} className="rounded-xl border px-4 py-3 text-sm font-bold disabled:opacity-50">{busy?'Searching…':'Search'}</button></form><button type="button" disabled={!results.some(a=>a.status==='approved')} onClick={()=>{setSelected('');setCreateOpen(true);}} className="rounded-xl bg-[#111A43] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">Create invoice</button></div>
    {results.length>0&&<p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">Select an application in the create-invoice dialog to continue.</p>}
    <FinanceActionModal open={createOpen} title="Create registration invoice" description="Choose the approved programme application for this registration fee." onClose={()=>setCreateOpen(false)} cancelLabel="Cancel"><div className="space-y-4"><label className="block text-xs font-semibold">Application<select value={selected} onChange={e=>setSelected(e.target.value)} className="mt-1 block w-full rounded-xl border p-3"><option value="">Choose an application</option>{results.filter(a=>a.status==='approved').map(a=><option key={a.id} value={a.id}>{a.reference_number} · {a.programme} · {a.academic_session} · {a.status}</option>)}</select></label><button type="button" disabled={!selected||busy} onClick={()=>void create()} className="w-full rounded-xl bg-[#111A43] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">Create registration invoice</button></div></FinanceActionModal>
    {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
    {notice&&<p role="status" className="text-sm text-emerald-700">{notice}</p>}
    {loading?<p className="text-sm">Loading registration invoices…</p>:invoices.length===0?<p className="text-sm text-slate-500">No registration invoices found.</p>:<><div className="hidden overflow-x-auto sm:block"><table className="w-full text-left text-xs"><thead><tr className="border-b"><th className="p-2">Account / Programme</th><th className="p-2">Session</th><th className="p-2">Due</th><th className="p-2">Paid</th><th className="p-2">Status</th><th className="p-2">Action</th></tr></thead><tbody>{invoices.map(i=><tr key={i.id} className="border-b"><td className="p-2"><span className="font-semibold">{i.student_name||'Student name unavailable'}</span><br/><span className="text-slate-500">{i.student_email||i.student_account_id}</span><br/>{i.programme_code}</td><td className="p-2">{i.academic_session}</td><td className="p-2">{money(i.fee_amount_ngn)}</td><td className="p-2">{money(i.amount_paid_ngn)}</td><td className="p-2">{i.status}</td><td className="p-2"><button type="button" onClick={()=>{setPaymentId(i.id);setPaymentOpen(true);}} className="rounded-lg border px-2 py-1">Record verified payment</button></td></tr>)}</tbody></table></div><div className="grid gap-3 sm:hidden">{invoices.map(i=><article key={i.id} className="rounded-xl border border-slate-200 p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-bold text-[#111A43]">{i.student_name||'Student name unavailable'}</p><p className="mt-1 break-all text-[11px] text-slate-500">{i.student_email||i.student_account_id}</p></div><span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold">{i.status}</span></div><div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs"><div><p className="text-slate-500">Programme · session</p><p className="mt-1 font-semibold">{i.programme_code} · {i.academic_session}</p></div><div className="text-right"><p className="text-slate-500">Due · paid</p><p className="mt-1 font-semibold tabular-nums">{money(i.fee_amount_ngn)} · {money(i.amount_paid_ngn)}</p></div></div><button type="button" onClick={()=>setPaymentId(i.id)} className="mt-3 w-full rounded-lg border border-[#111A43]/20 px-3 py-2 text-xs font-bold text-[#111A43]">Record verified payment</button></article>)}</div></>}
    {hasMore&&<div className="text-center"><button type="button" onClick={()=>void loadMore()} disabled={loadingMore} className="rounded-lg border px-4 py-2 text-xs font-semibold disabled:opacity-50">{loadingMore?'Loading…':'Load more registration invoices'}</button></div>}
    <FinanceActionModal open={paymentOpen} title="Record verified registration payment" description="Only record funds that have been independently confirmed in the bank account." onClose={()=>{setPaymentOpen(false);setPaymentId('');}} cancelLabel="Cancel"><form onSubmit={post} className="grid grid-cols-1 gap-4 sm:grid-cols-2"><p className="break-all rounded-lg bg-slate-50 p-3 font-mono text-xs sm:col-span-2">{paymentId}</p><label className="text-xs font-semibold">Amount (NGN)<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} className="mt-1 block w-full rounded-xl border p-3"/></label><label className="text-xs font-semibold">Bank transaction reference<input required minLength={5} maxLength={120} value={reference} onChange={e=>setReference(e.target.value)} className="mt-1 block w-full rounded-xl border p-3"/></label><button disabled={busy} className="rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2">Post verified payment</button></form></FinanceActionModal>
  </section>;
}
