import { startUpecProcessing } from '../../utils/upecProcessing';
import React,{useEffect,useState} from 'react';
import FinanceActionModal from './FinanceActionModal';
type Application={id:string;reference_number:string;programme:string;status:string;account_id:string};
type Invoice={id:string;student_account_id:string;student_name?:string|null;student_email?:string|null;programme_code:string;delivery_mode?:string;study_track?:string;billing_month:string;due_on:string;amount_due_ngn:number;amount_paid_ngn:number;status:string};
const root=(import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'')+'/api/staff/finance';
const auth=()=>({Authorization:'Bearer '+sessionStorage.getItem('upec_admin_session')});
async function parse(response:Response){const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed.');return data;}
const money=(n:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(n);
export default function InvoiceManager(){
  const [invoices,setInvoices]=useState<Invoice[]>([]);
  const [loading,setLoading]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [reload,setReload]=useState(0);
  const [hasMore,setHasMore]=useState(false);
  const [loadingMore,setLoadingMore]=useState(false);
  const [applicationQuery,setApplicationQuery]=useState('');
  const [applications,setApplications]=useState<Application[]>([]);
  const [selectedApplication,setSelectedApplication]=useState('');
  const [searching,setSearching]=useState(false);
  const chosen=applications.find(a=>a.id===selectedApplication);
  const studentId=chosen?.account_id||'';
  const programme=chosen?.programme||'';
  const feeProgrammeCode=/^(WAEC|NECO|NABTEB|OLEVEL)$/i.test(programme)?'OLEVEL':programme==='JAMB'?'JAMB':programme;
  const searchApplications=async(event:React.FormEvent)=>{
    event.preventDefault();setError('');setApplications([]);setSelectedApplication('');
    if(applicationQuery.trim().length<3){setError('Enter at least 3 characters of an application reference.');return;}
    setSearching(true);
    try{
      const data=await parse(await fetch(root+'/application-search?q='+encodeURIComponent(applicationQuery.trim()),{headers:auth()}));
      setApplications((data.applications||[]).filter((a:Application)=>a.status==='approved'&&['JAMB','WAEC','NECO','NABTEB','OLEVEL'].includes(a.programme)));
    }catch(e){setError(e instanceof Error?e.message:'Application search failed.');}
    finally{setSearching(false);}
  };
  const [month,setMonth]=useState(()=>new Date().toISOString().slice(0,7));
  const [dueOn,setDueOn]=useState('');
  const [deliveryMode,setDeliveryMode]=useState('full_time');
  const [studyTrack,setStudyTrack]=useState('all');
  const [paymentInvoice,setPaymentInvoice]=useState('');
  const [paymentAmount,setPaymentAmount]=useState('');
  const [reference,setReference]=useState('');
  const [createOpen,setCreateOpen]=useState(false);
  const [paymentOpen,setPaymentOpen]=useState(false);
  useEffect(()=>{const refresh=()=>setReload(value=>value+1);window.addEventListener('upec-admin-refresh-active-module',refresh);return()=>window.removeEventListener('upec-admin-refresh-active-module',refresh);},[]);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError('');
    (async()=>{
      try{
        const data=await parse(await fetch(root+'/invoices?limit=100&offset=0',{headers:auth(),signal:controller.signal}));
        if(!controller.signal.aborted){setInvoices(Array.isArray(data.invoices)?data.invoices:[]);setHasMore(Boolean(data.hasMore));}
      }catch(e){
        if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Unable to load invoices.');
      }finally{
        if(!controller.signal.aborted)setLoading(false);
      }
    })();
    return()=>controller.abort();
  },[reload]);
  const loadMore=async()=>{
    if(loadingMore||!hasMore)return;
    setLoadingMore(true);setError('');
    try{
      const data=await parse(await fetch(root+'/invoices?limit=100&offset='+invoices.length,{headers:auth()}));
      setInvoices(current=>{const seen=new Set(current.map(row=>row.id));return [...current,...(data.invoices||[]).filter((row:Invoice)=>!seen.has(row.id))];});
      setHasMore(Boolean(data.hasMore));
    }catch(e){setError(e instanceof Error?e.message:'Unable to load more invoices.');}
    finally{setLoadingMore(false);}
  };
  const create=async(event:React.FormEvent)=>{
    event.preventDefault();
    if(!chosen||!studentId){setError('Select an approved programme application first.');return;}

    const processing=startUpecProcessing('Creating the monthly student invoice…');setSaving(true);setError('');setNotice('');
    try{
      await parse(await fetch(root+'/invoices',{method:'POST',headers:{...auth(),'Content-Type':'application/json'},
        body:JSON.stringify({studentId:studentId.trim(),programmeCode:feeProgrammeCode,billingMonth:month+'-01',dueOn,deliveryMode,studyTrack:feeProgrammeCode==='OLEVEL'&&deliveryMode==='full_time'?studyTrack:'all'})}));
      setNotice('Monthly invoice created.');setReload(n=>n+1);setCreateOpen(false);
    }catch(e){setError(e instanceof Error?e.message:'Unable to create invoice.');}
    finally{setSaving(false);processing.end();}
  };
  const record=async(event:React.FormEvent)=>{
    event.preventDefault();
    const amountNgn=Number(paymentAmount);
    if(!Number.isFinite(amountNgn)||amountNgn<=0||reference.trim().length<5){setError('Enter a valid payment amount and transaction reference.');return;}

    const processing=startUpecProcessing('Recording the independently verified monthly fee payment…');setSaving(true);setError('');setNotice('');
    try{
      await parse(await fetch(root+'/invoices/'+encodeURIComponent(paymentInvoice)+'/payments',{
        method:'POST',headers:{...auth(),'Content-Type':'application/json'},
        body:JSON.stringify({amountNgn,reference:reference.trim()})
      }));
      setNotice('Verified payment recorded.');setPaymentInvoice('');setPaymentAmount('');setReference('');setPaymentOpen(false);setReload(n=>n+1);
    }catch(e){setError(e instanceof Error?e.message:'Unable to record payment.');}
    finally{setSaving(false);processing.end();}
  };
  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <h2 className="text-lg font-bold text-[#111A43]">Monthly invoices and verified payments</h2>
    <p className="text-xs text-amber-800">Record a payment only after checking the actual bank transfer. Receipt approval alone is not proof of funds.</p>
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-end"><form onSubmit={searchApplications} className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-end"><label className="min-w-0 flex-1 text-xs font-semibold">Application reference<input value={applicationQuery} onChange={e=>setApplicationQuery(e.target.value)} required minLength={3} maxLength={100} placeholder="Search reference" className="mt-1 block w-full rounded-xl border p-3 text-sm"/></label><button disabled={searching} className="rounded-xl border px-4 py-3 text-sm font-bold disabled:opacity-50">{searching?'Searching…':'Find approved student'}</button></form><button type="button" onClick={()=>setCreateOpen(true)} disabled={!applications.some(a=>a.status==='approved'&&['JAMB','WAEC','NECO','NABTEB','OLEVEL'].includes(a.programme))} className="rounded-xl bg-[#111A43] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">Create invoice</button></div>
    {applications.length>0&&<p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">Selected student: <strong className="text-[#111A43]">{chosen?.reference_number||'Choose an approved application'}</strong> · {programme||'No programme selected'}</p>}
    <FinanceActionModal open={createOpen} title="Create monthly invoice" description="Create a monthly fee invoice for an approved student application." onClose={()=>setCreateOpen(false)} cancelLabel="Cancel"><form onSubmit={create} className="grid grid-cols-1 gap-4 sm:grid-cols-2"><label className="text-xs font-semibold sm:col-span-2">Approved application<select required value={selectedApplication} onChange={e=>setSelectedApplication(e.target.value)} className="mt-1 block w-full rounded-xl border p-3"><option value="">Select an approved application</option>{applications.filter(a=>a.status==='approved'&&['IJMB','JAMB','WAEC'].includes(a.programme)).map(a=><option key={a.id} value={a.id}>{a.reference_number} · {a.programme}</option>)}</select></label>{feeProgrammeCode==='OLEVEL'&&<><label className="text-xs font-semibold sm:col-span-2">Study track<select required value={studyTrack} onChange={e=>setStudyTrack(e.target.value)} className="mt-1 block w-full rounded-xl border p-3"><option value="science">Science</option><option value="arts">Arts</option><option value="social_science">Social Science</option></select></label></> }<label className="text-xs font-semibold sm:col-span-2">Coaching schedule<select required value={deliveryMode} onChange={e=>{setDeliveryMode(e.target.value);setStudyTrack('all');}} className="mt-1 block w-full rounded-xl border p-3"><option value="full_time">Full-Time (8:00 a.m. – 6:00 p.m.)</option><option value="after_school">After-School (4:00 p.m. – 6:00 p.m.)</option></select></label><label className="text-xs font-semibold">Billing month<input required type="month" value={month} onChange={e=>setMonth(e.target.value)} className="mt-1 block w-full rounded-xl border p-3"/></label><label className="text-xs font-semibold">Due date<input required type="date" value={dueOn} onChange={e=>setDueOn(e.target.value)} className="mt-1 block w-full rounded-xl border p-3"/></label><button disabled={saving||!chosen} className="rounded-xl bg-[#111A43] px-4 py-3 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2">Create invoice</button></form></FinanceActionModal>
    {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
    {notice&&<p role="status" className="text-sm text-emerald-700">{notice}</p>}
    {loading?<p className="text-sm">Loading invoices…</p>:invoices.length===0?<p className="text-sm text-slate-500">No monthly invoices found.</p>:<><div className="hidden overflow-x-auto sm:block"><table className="w-full text-left text-xs"><thead><tr className="border-b"><th className="p-2">Account / Programme</th><th className="p-2">Billing month</th><th className="p-2">Due</th><th className="p-2">Paid</th><th className="p-2">Status</th><th className="p-2">Action</th></tr></thead><tbody>{invoices.map(i=><tr key={i.id} className="border-b"><td className="p-2"><span className="font-semibold">{i.student_name||'Student name unavailable'}</span><br/><span className="text-slate-500">{i.student_email||i.student_account_id}</span><br/>{i.programme_code}</td><td className="p-2">{i.billing_month}</td><td className="p-2">{money(i.amount_due_ngn)}</td><td className="p-2">{money(i.amount_paid_ngn)}</td><td className="p-2">{i.status}</td><td className="p-2"><button type="button" onClick={()=>{setPaymentInvoice(i.id);setPaymentOpen(true);}} className="rounded-lg border px-2 py-1">Record verified payment</button></td></tr>)}</tbody></table></div><div className="grid gap-3 sm:hidden">{invoices.map(i=><article key={i.id} className="rounded-xl border border-slate-200 p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-bold text-[#111A43]">{i.student_name||'Student name unavailable'}</p><p className="mt-1 break-all text-[11px] text-slate-500">{i.student_email||i.student_account_id}</p></div><span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold">{i.status}</span></div><div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs"><div><p className="text-slate-500">Programme · schedule · track · month</p><p className="mt-1 font-semibold">{i.programme_code} · {i.delivery_mode||'all'} · {i.study_track||'all'} · {i.billing_month}</p></div><div className="text-right"><p className="text-slate-500">Due · paid</p><p className="mt-1 font-semibold tabular-nums">{money(i.amount_due_ngn)} · {money(i.amount_paid_ngn)}</p></div></div><button type="button" onClick={()=>setPaymentInvoice(i.id)} className="mt-3 w-full rounded-lg border border-[#111A43]/20 px-3 py-2 text-xs font-bold text-[#111A43]">Record verified payment</button></article>)}</div></>}
    {hasMore&&<div className="text-center"><button type="button" onClick={()=>void loadMore()} disabled={loadingMore} className="rounded-lg border px-4 py-2 text-xs font-semibold disabled:opacity-50">{loadingMore?'Loading…':'Load more invoices'}</button></div>}
    <FinanceActionModal open={paymentOpen} title="Record verified payment" description="Only record a payment after independently confirming the transfer in the bank account." onClose={()=>{setPaymentOpen(false);setPaymentInvoice('');}} cancelLabel="Cancel"><form onSubmit={record} className="grid grid-cols-1 gap-4 sm:grid-cols-2"><p className="break-all rounded-lg bg-slate-50 p-3 font-mono text-xs sm:col-span-2">{paymentInvoice}</p><label className="text-xs font-semibold">Verified amount (NGN)<input required type="number" min="0.01" step="0.01" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)} className="mt-1 block w-full rounded-xl border p-3"/></label><label className="text-xs font-semibold">Bank transaction reference<input required minLength={5} maxLength={120} value={reference} onChange={e=>setReference(e.target.value)} className="mt-1 block w-full rounded-xl border p-3"/></label><button disabled={saving} className="rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2">Post verified payment</button></form></FinanceActionModal>
  </section>;
}
