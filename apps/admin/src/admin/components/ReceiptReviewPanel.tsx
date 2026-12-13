import React, { useCallback, useEffect, useState } from 'react';
import { startUpecProcessing } from '../../utils/upecProcessing';

type Kind = 'registration' | 'application' | 'monthly';
type Receipt = {
  id:string; student_account_id:string; application_id?:string|null; monthly_fee_id?:string|null;
  invoice_id?:string; review_status:string; created_at:string; mime_type:string;
  transfer_amount_ngn?:number|string; bank_reference?:string; rejection_reason?:string|null;
  student?:{full_name?:string;email?:string;student_id?:string}|null;
  invoice?:{programme_code?:string;academic_session?:string;fee_amount_ngn?:number|string;amount_paid_ngn?:number|string}|null;
};
const root=(import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'');
const endpoint=(kind:Kind)=>root+'/api/staff/finance/'+({registration:'registration-receipts',application:'application-receipts',monthly:'monthly-receipts'}[kind]);
const auth=()=>({Authorization:'Bearer '+sessionStorage.getItem('upec_admin_session')});
async function read(response:Response){const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'Could not complete this action.');return data;}

export default function ReceiptReviewPanel(){
 const [kind,setKind]=useState<Kind>('registration'),[status,setStatus]=useState('pending');
 const [receipts,setReceipts]=useState<Receipt[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const [message,setMessage]=useState(''),[saving,setSaving]=useState<string|null>(null),[refresh,setRefresh]=useState(0);
 const [previewFile,setPreviewFile]=useState<{url:string;mime:string;id:string}|null>(null),[previewing,setPreviewing]=useState<string|null>(null);
 const load=useCallback(async(signal?:AbortSignal)=>{
  setLoading(true);setError('');
  try{const data=await read(await fetch(endpoint(kind)+'?status='+status+'&limit=100&offset=0',{headers:auth(),signal}));
   setReceipts(data.receipts||[]);
  }catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:'Unable to load receipts.');}
  finally{if(!signal?.aborted)setLoading(false);}
 },[kind,status]);
 useEffect(()=>{const controller=new AbortController();void load(controller.signal);return()=>controller.abort();},[load,refresh]);
 useEffect(()=>{const refreshPanel=()=>setRefresh(v=>v+1);window.addEventListener('upec-admin-refresh-active-module',refreshPanel);const timer=window.setInterval(()=>setRefresh(v=>v+1),30000);return()=>{window.removeEventListener('upec-admin-refresh-active-module',refreshPanel);window.clearInterval(timer);};},[]);
 const preview=async(receipt:Receipt)=>{
  setError('');setPreviewing(receipt.id);
  try{const data=await read(await fetch(endpoint(kind)+'/'+encodeURIComponent(receipt.id)+'/preview',{headers:auth()}));
   const url=data.previewUrl||data.url;if(typeof url!=='string'||!url.startsWith('https://'))throw Error('Unable to open this receipt.');
   setPreviewFile({url,mime:receipt.mime_type||data.mimeType||'application/pdf',id:receipt.id});
  }catch(e){setError(e instanceof Error?e.message:'Unable to open this receipt.');}
  finally{setPreviewing(null);}
 };
 const review=async(receipt:Receipt,decision:'approved'|'rejected')=>{
  let reason='';
  if(decision==='rejected'){reason=window.prompt('Why are you rejecting this receipt?')?.trim()||'';if(reason.length<5){setError('Please enter a reason (at least 5 characters).');return;}}
  if(!window.confirm(decision==='approved'?'Approve this receipt and record the payment?':'Reject this receipt and notify the student?'))return;
  const processing=startUpecProcessing(decision==='approved'?'Approving payment…':'Rejecting receipt…');setSaving(receipt.id);setError('');setMessage('');
  try{
   const body=kind==='registration'?{status:decision,...(decision==='rejected'?{reason}:{})}:{status:decision};
   const data=await read(await fetch(endpoint(kind)+'/'+encodeURIComponent(receipt.id)+'/review',{method:'PATCH',headers:{...auth(),'Content-Type':'application/json'},body:JSON.stringify(body)}));
   setMessage(decision==='approved'?'Payment approved and recorded.':'Receipt rejected. The student can now see the reason.');
   setRefresh(v=>v+1);
  }catch(e){setError(e instanceof Error?e.message:'Unable to review this receipt.');}
  finally{setSaving(null);processing.end();}
 };
 const name=(r:Receipt)=>r.student?.full_name||r.student?.student_id||'Student';
 const amount=(r:Receipt)=>r.transfer_amount_ngn==null?'':new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN'}).format(Number(r.transfer_amount_ngn));
 return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
  <div><h2 className="text-lg font-bold text-[#111A43]">Payment receipts</h2><p className="mt-1 text-xs text-slate-500">Open each receipt, check the details, then approve or reject it.</p></div>
  <div className="flex flex-wrap gap-3">
   <label className="text-xs font-semibold">Payment type<select value={kind} onChange={e=>setKind(e.target.value as Kind)} className="ml-2 rounded-lg border p-2"><option value="registration">Registration fees</option><option value="monthly">Monthly fees</option><option value="application">Application fees</option></select></label>
   <label className="text-xs font-semibold">Status<select value={status} onChange={e=>setStatus(e.target.value)} className="ml-2 rounded-lg border p-2"><option value="pending">Needs review</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All receipts</option></select></label>
   <button type="button" onClick={()=>setRefresh(v=>v+1)} className="rounded-lg border px-3 py-2 text-xs font-semibold">Refresh</button>
  </div>
  {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  {message&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
  {loading?<p className="py-8 text-center text-sm text-slate-500">Loading receipts…</p>:receipts.length===0?<p className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">{status==='pending'?'No receipts are waiting for review.':'No receipts found.'}</p>:
   <div className="space-y-3">{receipts.map(receipt=><article key={receipt.id} className="rounded-xl border border-slate-200 p-3 sm:p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
     <div className="min-w-0"><p className="font-bold text-sm text-[#111A43]">{name(receipt)}</p><p className="mt-1 text-xs text-slate-500">{receipt.student?.email||receipt.student_account_id}</p>
      {receipt.invoice&&<p className="mt-1 text-xs text-slate-600">{receipt.invoice.programme_code||'Registration'} · {receipt.invoice.academic_session||''}</p>}
      <p className="mt-1 break-all text-xs text-slate-500">Bank reference: {receipt.bank_reference||receipt.id}</p>
      <p className="mt-1 text-xs text-slate-500">Submitted {new Date(receipt.created_at).toLocaleString('en-NG')}</p>
     </div>
     <div className="text-right"><p className="font-extrabold text-[#111A43]">{amount(receipt)}</p><span className={'mt-1 inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold capitalize '+(receipt.review_status==='approved'?'bg-emerald-50 text-emerald-700':receipt.review_status==='rejected'?'bg-rose-50 text-rose-700':'bg-amber-50 text-amber-800')}>{receipt.review_status}</span></div>
    </div>
    {receipt.rejection_reason&&<p className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">Reason: {receipt.rejection_reason}</p>}
    <div className="mt-3 flex flex-wrap gap-2">
     <button type="button" onClick={()=>void preview(receipt)} disabled={previewing===receipt.id} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-[#111A43]">{previewing===receipt.id?'Opening…':'View receipt'}</button>
     {receipt.review_status==='pending'&&<><button type="button" disabled={saving!==null} onClick={()=>void review(receipt,'approved')} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{saving===receipt.id?'Saving…':'Approve payment'}</button><button type="button" disabled={saving!==null} onClick={()=>void review(receipt,'rejected')} className="rounded-lg bg-[#C62839] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Reject</button></>}
    </div>
   </article>)}</div>}
  {previewFile&&<div role="dialog" aria-modal="true" aria-label="Payment receipt preview" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-6" onClick={()=>setPreviewFile(null)}><div className="max-h-[94dvh] w-full max-w-5xl overflow-hidden rounded-2xl bg-white p-3" onClick={e=>e.stopPropagation()}><div className="mb-3 flex items-center justify-between"><strong className="text-sm text-[#111A43]">Payment receipt</strong><button type="button" onClick={()=>setPreviewFile(null)} className="rounded-lg border px-3 py-2 text-xs font-bold">Close</button></div>{previewFile.mime.startsWith('image/')?<img src={previewFile.url} alt="Student payment receipt" className="max-h-[82dvh] w-full object-contain"/>:<iframe title="Student payment receipt" src={previewFile.url} className="h-[82dvh] w-full rounded-lg border"/>}</div></div>}
 </section>;
}
