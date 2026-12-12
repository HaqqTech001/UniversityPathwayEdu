import { startUpecProcessing } from '../../utils/upecProcessing';
import React, { useCallback, useEffect, useState } from 'react';

type Receipt = {id:string;student_account_id:string;application_id?:string;monthly_fee_id?:string;review_status:string;created_at:string;mime_type:string};
type Kind = 'application'|'monthly';
const root = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/,'');
const endpoint = (kind:Kind) => root+'/api/staff/finance/'+(kind==='application'?'application-receipts':'monthly-receipts');
const auth = () => ({Authorization:'Bearer '+sessionStorage.getItem('upec_admin_session')});
async function read(response:Response) { const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed.');return data; }

export default function ReceiptReviewPanel(){
  const [kind,setKind]=useState<Kind>('application');
  const [status,setStatus]=useState('pending');
  const [receipts,setReceipts]=useState<Receipt[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [saving,setSaving]=useState<string|null>(null);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{const refreshPanel=()=>setRefresh(value=>value+1);window.addEventListener('upec-admin-refresh-active-module',refreshPanel);return()=>window.removeEventListener('upec-admin-refresh-active-module',refreshPanel);},[]);
  const [hasMore,setHasMore]=useState(false);
  const [loadingMore,setLoadingMore]=useState(false);
  const [previewFile,setPreviewFile]=useState<{url:string;mime:string;id:string}|null>(null);
  const [previewing,setPreviewing]=useState<string|null>(null);
  const load=useCallback(async(signal:AbortSignal)=>{
    setLoading(true);setError('');setReceipts([]);
    try{
      const data=await read(await fetch(endpoint(kind)+'?status='+status+'&limit=100&offset=0',{headers:auth(),signal}));
      if(!signal.aborted){setReceipts(data.receipts||[]);setHasMore(Boolean(data.hasMore));}
    }catch(e){if(!signal.aborted)setError(e instanceof Error?e.message:'Could not load receipts.');}
    finally{if(!signal.aborted)setLoading(false);}
  },[kind,status]);
  useEffect(()=>{const controller=new AbortController();void load(controller.signal);return()=>controller.abort();},[load,refresh]);
  const loadMore=async()=>{
    if(loadingMore||!hasMore)return;
    setLoadingMore(true);setError('');
    try{
      const data=await read(await fetch(endpoint(kind)+'?status='+status+'&limit=100&offset='+receipts.length,{headers:auth()}));
      setReceipts(current=>{const seen=new Set(current.map(row=>row.id));return [...current,...(data.receipts||[]).filter((row:Receipt)=>!seen.has(row.id))];});
      setHasMore(Boolean(data.hasMore));
    }catch(e){setError(e instanceof Error?e.message:'Unable to load more receipts.');}
    finally{setLoadingMore(false);}
  };
  const preview=async(receipt:Receipt)=>{
    setError('');setPreviewing(receipt.id);
    try{
      const data=await read(await fetch(endpoint(kind)+'/'+encodeURIComponent(receipt.id)+'/preview',{headers:auth()}));
      if(typeof data.previewUrl!=='string'||!data.previewUrl.startsWith('https://'))throw Error('Secure preview unavailable.');
      setPreviewFile({url:data.previewUrl,mime:receipt.mime_type||'application/pdf',id:receipt.id});
    }catch(e){setError(e instanceof Error?e.message:'Unable to preview receipt.');}
    finally{setPreviewing(null);}
  };
  const review=async(id:string,decision:'approved'|'rejected')=>{
    if(!window.confirm('Mark this receipt as '+decision+'? This does NOT record a bank payment.'))return;
    const processing=startUpecProcessing(decision==='approved'?'Reviewing and approving the submitted payment evidence…':'Recording the payment evidence rejection…');setSaving(id);setError('');setMessage('');
    try{
      const data=await read(await fetch(endpoint(kind)+'/'+encodeURIComponent(id)+'/review',{
        method:'PATCH',headers:{...auth(),'Content-Type':'application/json'},body:JSON.stringify({status:decision})
      }));
      setMessage(data.message||'Receipt reviewed. Bank transfer must be verified and recorded separately.');
      setRefresh(n=>n+1);
    }catch(e){setError(e instanceof Error?e.message:'Unable to review receipt.');}
    finally{setSaving(null);processing.end();}
  };
  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div><h2 className="text-lg font-bold text-[#111A43]">Payment evidence review</h2>
      <p className="text-xs text-amber-800 mt-1">Approving a receipt does not confirm or record payment. Independently verify the bank transfer and post it to the correct invoice.</p></div>
    <div className="flex flex-wrap items-center gap-3">
      <label className="text-xs font-semibold">Receipt type <select value={kind} onChange={e=>setKind(e.target.value as Kind)} className="ml-2 rounded-lg border p-2"><option value="application">Application</option><option value="monthly">Monthly lessons</option></select></label>
      <label className="text-xs font-semibold">Status <select value={status} onChange={e=>setStatus(e.target.value)} className="ml-2 rounded-lg border p-2"><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All</option></select></label>

    </div>
    {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
    {message&&<p role="status" className="text-sm text-emerald-700">{message}</p>}
    {loading?<p className="text-sm">Loading receipts…</p>:receipts.length===0?<p className="text-sm text-slate-500">No receipts for this filter.</p>:(
      <>
      <div className="hidden overflow-x-auto sm:block"><table className="w-full text-left text-xs"><thead><tr className="border-b text-slate-500"><th className="p-2">Receipt</th><th className="p-2">Student account</th><th className="p-2">Submitted</th><th className="p-2">Status</th><th className="p-2">Actions</th></tr></thead><tbody>
      {receipts.map(receipt=><tr key={receipt.id} className="border-b"><td className="p-2 font-mono break-all">{receipt.id}</td><td className="p-2 font-mono break-all">{receipt.student_account_id}</td><td className="p-2">{new Date(receipt.created_at).toLocaleDateString('en-NG')}</td><td className="p-2">{receipt.review_status}</td><td className="p-2"><div className="flex gap-2">
        <button type="button" onClick={()=>void preview(receipt)} disabled={previewing===receipt.id} className="rounded-lg border px-2 py-1 disabled:opacity-50">{previewing===receipt.id?'Loading…':'Preview'}</button>
        {receipt.review_status==='pending'&&<><button type="button" disabled={saving!==null} onClick={()=>review(receipt.id,'approved')} className="rounded-lg bg-emerald-700 px-2 py-1 text-white disabled:opacity-50">Approve evidence</button><button type="button" disabled={saving!==null} onClick={()=>review(receipt.id,'rejected')} className="rounded-lg bg-[#C62839] px-2 py-1 text-white disabled:opacity-50">Reject</button></>}
      </div></td></tr>)}</tbody></table></div>
      <div className="grid gap-3 sm:hidden">{receipts.map(receipt=><article key={receipt.id} className="rounded-xl border border-slate-200 p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="break-all font-mono text-xs font-semibold text-[#111A43]">{receipt.id}</p><p className="mt-1 break-all text-[11px] text-slate-500">{receipt.student_account_id}</p></div><span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold">{receipt.review_status}</span></div><p className="mt-2 text-[11px] text-slate-500">Submitted {new Date(receipt.created_at).toLocaleDateString('en-NG')}</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={()=>void preview(receipt)} disabled={previewing===receipt.id} className="flex-1 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50">{previewing===receipt.id?'Loading…':'Preview'}</button>{receipt.review_status==='pending'&&<><button type="button" disabled={saving!==null} onClick={()=>review(receipt.id,'approved')} className="flex-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Approve</button><button type="button" disabled={saving!==null} onClick={()=>review(receipt.id,'rejected')} className="rounded-lg bg-[#C62839] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Reject</button></>}</div></article>)}</div>
      </>
    )}
    {hasMore&&<div className="text-center"><button type="button" onClick={()=>void loadMore()} disabled={loadingMore} className="rounded-lg border px-4 py-2 text-xs font-semibold disabled:opacity-50">{loadingMore?'Loading…':'Load more receipts'}</button></div>}
    {previewFile&&<div role="dialog" aria-modal="true" aria-label="Payment receipt preview" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6" onClick={()=>setPreviewFile(null)}><div className="max-h-[92dvh] w-full max-w-4xl overflow-hidden rounded-2xl bg-white p-3" onClick={event=>event.stopPropagation()}><div className="mb-3 flex items-center justify-between gap-3"><strong className="truncate text-sm text-[#111A43]">Payment receipt · {previewFile.id}</strong><button type="button" onClick={()=>setPreviewFile(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">Close</button></div>{previewFile.mime.startsWith('image/')?<img src={previewFile.url} alt="Private payment receipt" className="max-h-[78dvh] w-full object-contain"/>:<iframe title="Private payment receipt" src={previewFile.url} className="h-[78dvh] w-full rounded-lg border border-slate-200"/>}</div></div>}
  </section>;
}
