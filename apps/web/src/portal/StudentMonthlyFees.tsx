import {useEffect,useRef,useState} from 'react';
import {getStudentToken} from '../context/AuthContext';

type Fee={id:string;programme_code:string;delivery_mode?:string;study_track?:string;billing_month:string;due_on?:string|null;amount_due_ngn:number;amount_paid_ngn:number;status:string};
type Receipt={id:string;monthly_fee_id:string;review_status:string;rejection_reason?:string|null;created_at:string};
const api=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'')+'/api/student/finance';
const allowed=['application/pdf','image/jpeg','image/png'];
const money=(v:number)=>Number(v).toLocaleString('en-NG',{style:'currency',currency:'NGN'});

export default function StudentMonthlyFees(){
 const [fees,setFees]=useState<Fee[]>([]);
 const [receipts,setReceipts]=useState<Receipt[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [selectedFee,setSelectedFee]=useState('');
 const [file,setFile]=useState<File|null>(null);
 const [dragging,setDragging]=useState(false);
 const [uploading,setUploading]=useState(false);
 const [message,setMessage]=useState('');
 const [messageIsError,setMessageIsError]=useState(false);
 const [reload,setReload]=useState(0);
 const [preview,setPreview]=useState<{url:string;mime:string;name:string}|null>(null);
 const [previewLoading,setPreviewLoading]=useState('');
 const [localPreview,setLocalPreview]=useState('');
 const pendingFeeIds=new Set(receipts.filter(receipt=>receipt.review_status==='pending').map(receipt=>receipt.monthly_fee_id));
 const payableFees=fees.filter(f=>f.status!=='waived'&&Math.max(0,Number(f.amount_due_ngn)-Number(f.amount_paid_ngn))>0&&!pendingFeeIds.has(f.id));
 useEffect(()=>{if(!file){setLocalPreview('');return;}const url=URL.createObjectURL(file);setLocalPreview(url);return()=>URL.revokeObjectURL(url);},[file]);
 const openPreview=async(receipt:Receipt)=>{const token=getStudentToken();if(!token)return;setPreviewLoading(receipt.id);try{const response=await fetch(api+'/monthly-receipts/'+encodeURIComponent(receipt.id)+'/preview',{headers:{Authorization:'Bearer '+token}});const data=await response.json().catch(()=>({}));if(!response.ok||!data.url?.startsWith('https://'))throw Error(data.error||'Receipt preview unavailable.');setPreview({url:data.url,mime:data.mimeType||'application/pdf',name:receipt.id});}catch(e){setMessageIsError(true);setMessage(e instanceof Error?e.message:'Unable to preview receipt.');}finally{setPreviewLoading('');}};
 const input=useRef<HTMLInputElement>(null);
 useEffect(()=>{
  const controller=new AbortController();
  const token=getStudentToken();
  if(!token){setError('Sign in to view fees.');setLoading(false);return;}
  setLoading(true);setError('');
  Promise.all(['/monthly-fees','/monthly-receipts'].map(async route=>{
   const response=await fetch(api+route,{headers:{Authorization:'Bearer '+token},signal:controller.signal});
   const json=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(json.error||'Unable to fetch payment records.');
   return json;
  })).then(([monthly,evidence])=>{setFees(monthly.fees||[]);setReceipts(evidence.receipts||[]);}).catch(e=>{if(e.name!=='AbortError')setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[reload]);
 const choose=(candidate:File|undefined)=>{
  setMessage('');setMessageIsError(false);
  if(!candidate)return;
  if(!allowed.includes(candidate.type)||candidate.size<1||candidate.size>5242880){setFile(null);setMessageIsError(true);setMessage('Choose a PDF, JPG or PNG receipt under 5 MB.');return;}
  setFile(candidate);
 };
 const submit=async(event:React.FormEvent)=>{
  event.preventDefault();setMessage('');setMessageIsError(false);
  if(!selectedFee||!payableFees.some(f=>f.id===selectedFee)){setMessageIsError(true);setMessage('Choose an outstanding monthly fee without a receipt already awaiting review.');return;}
  if(!file){setMessageIsError(true);setMessage('Choose a receipt to upload.');return;}
  const token=getStudentToken();if(!token){setMessageIsError(true);setMessage('Sign in before uploading.');return;}
  setUploading(true);
  try{
   const post=async(route:string,body:object)=>{
    const response=await fetch(api+route,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const json=await response.json().catch(()=>({}));
    if(!response.ok)throw Error(json.error||'Receipt service unavailable.');
    return json;
   };
   const signed=await post('/monthly-receipts/upload-url',{monthlyFeeId:selectedFee,mimeType:file.type,sizeBytes:file.size});
   if(typeof signed.signedUrl!=='string'||!signed.signedUrl.startsWith('https://')||typeof signed.path!=='string'||!signed.path)throw Error('The server did not provide a valid secure upload destination.');
   const uploaded=await fetch(signed.signedUrl,{method:'PUT',headers:{'Content-Type':file.type},body:file});
   if(!uploaded.ok)throw Error('Receipt file upload failed.');
   const confirmed=await post('/monthly-receipts/confirm',{monthlyFeeId:selectedFee,path:signed.path,mimeType:file.type});
   if(!confirmed.receipt?.id)throw Error('The server did not confirm this receipt.');
   setMessage('Receipt submitted for finance review. Reference: '+confirmed.receipt.id+'. This does not confirm payment.');
   setFile(null);if(input.current)input.current.value='';
   setReload(value=>value+1);
  }catch(e){setMessageIsError(true);setMessage(e instanceof Error?e.message:'Unable to upload receipt.');}
  finally{setUploading(false);}
 };
 return <section className="rounded-2xl border border-slate-200 bg-white p-6" aria-labelledby="monthly-fees-heading">
  <h2 id="monthly-fees-heading" className="text-xl font-extrabold text-[#111A43]">Monthly Lesson Fees</h2>
  <p className="mt-2 text-sm text-slate-600">Charges are based on your enrolled programme. Payment records are updated by the institution after verification.</p>
  {loading?<div className="mt-5 space-y-3">{[1,2,3].map(n=><div key={n} className="animate-pulse rounded-xl border border-slate-200 bg-white p-4"><div className="h-3 w-32 rounded bg-slate-100"/><div className="mt-3 h-4 w-48 rounded bg-slate-100"/></div>)}</div>:error?<p role="alert" className="mt-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>:fees.length===0?<p className="mt-5 rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">No monthly fee records have been issued yet.</p>:<div className="mt-6 space-y-3">{fees.map(f=>{const balance=Math.max(0,f.amount_due_ngn-f.amount_paid_ngn);return <article key={f.id} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-extrabold text-[#111A43]">{f.billing_month}</p><p className="mt-1 text-xs text-slate-500">{f.programme_code}{f.delivery_mode&&f.delivery_mode!=='all'?' · '+f.delivery_mode.replaceAll('_',' '):''}{f.study_track&&f.study_track!=='all'?' · '+f.study_track.replaceAll('_',' '):''}</p>{f.due_on&&<p className="mt-1 text-[10px] text-slate-400">Due {new Date(f.due_on+'T00:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'})}</p>}</div><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold capitalize ${f.status==='paid'?'bg-emerald-50 text-emerald-700':balance>0?'bg-amber-50 text-amber-800':'bg-slate-100 text-slate-600'}`}>{pendingFeeIds.has(f.id)?'Receipt under review':f.status.replaceAll('_',' ')}</span></div><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3"><div><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Monthly charge</p><p className="mt-1 text-sm font-bold text-[#111A43]">{money(f.amount_due_ngn)}</p></div><div><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Verified paid</p><p className="mt-1 text-sm font-bold text-emerald-700">{money(f.amount_paid_ngn)}</p></div><div className="col-span-2 border-t border-slate-100 pt-3 sm:col-span-1 sm:border-0 sm:pt-0"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Outstanding</p><p className="mt-1 text-sm font-extrabold text-[#C62839]">{money(balance)}</p></div></div></article>})}</div>}
  <form onSubmit={submit} className="mt-8 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
   <h3 className="font-bold text-[#111A43]">Submit monthly payment receipt</h3>
   <p className="text-sm text-slate-600">Upload proof of payment for the correct month. Finance staff will review it before your balance is updated.</p>
   <label className="block text-sm font-semibold text-slate-700" htmlFor="monthly-fee-select">Monthly fee</label>
   <select id="monthly-fee-select" required value={selectedFee} onChange={e=>setSelectedFee(e.target.value)} disabled={loading||uploading||payableFees.length===0} className="w-full rounded-lg border border-slate-300 bg-white p-3">
    <option value="">{payableFees.length?'Select month and programme':'No eligible outstanding fee'}</option>
    {payableFees.map(f=><option key={f.id} value={f.id}>{f.billing_month} — {f.programme_code}{f.delivery_mode&&f.delivery_mode!=='all'?' · '+f.delivery_mode.replaceAll('_',' '):''}{f.study_track&&f.study_track!=='all'?' · '+f.study_track.replaceAll('_',' '):''} — {money(Math.max(0,f.amount_due_ngn-f.amount_paid_ngn))} outstanding</option>)}
   </select>
   {!loading&&!error&&payableFees.length===0&&<p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">{fees.some(f=>pendingFeeIds.has(f.id))?'A receipt for your outstanding fee is already awaiting Finance review. You can submit another receipt if Finance rejects it.':'There are no outstanding monthly fees available for receipt submission.'}</p>}
   <div onDragOver={e=>{e.preventDefault();if(!uploading)setDragging(true);}} onDragLeave={e=>{e.preventDefault();setDragging(false);}} onDrop={e=>{e.preventDefault();setDragging(false);if(!uploading)choose(e.dataTransfer.files[0]);}} className={'rounded-xl border-2 border-dashed p-6 text-center '+(dragging?'border-[#C62839] bg-red-50':'border-slate-300 bg-white')}>
    <p className="text-sm text-slate-700">{file?file.name:'Drag and drop your receipt here, or browse your device'}</p>
    {file&&<div className="mt-3 rounded-xl border border-slate-200 bg-white p-3 text-left"><div className="flex items-center justify-between gap-2 text-xs"><strong className="min-w-0 truncate text-[#111A43]">{file.name}</strong><span className="shrink-0 text-slate-500">{(file.size/1048576).toFixed(2)} MB</span></div>{file.type.startsWith('image/')?<img src={localPreview} alt="Selected monthly receipt preview" className="mt-3 max-h-72 w-full rounded-lg object-contain"/>:<p className="mt-3 text-xs text-slate-500">PDF selected — it will be securely stored and available to authorised finance staff.</p>}</div>}
    <input ref={input} type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" className="sr-only" disabled={uploading} onChange={e=>choose(e.target.files?.[0])} />
    <button type="button" disabled={uploading} onClick={()=>input.current?.click()} className="mt-3 rounded-lg bg-[#111A43] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Browse files</button>
    <p className="mt-2 text-xs text-slate-500">PDF, JPG or PNG · Maximum 5 MB</p>
   </div>
   <button type="submit" disabled={uploading||loading||!file||!selectedFee||!payableFees.some(f=>f.id===selectedFee)} className="rounded-lg bg-[#C62839] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{uploading?'Uploading…':'Submit receipt for review'}</button>
   {message&&<p role={messageIsError?'alert':'status'} className={'text-sm '+(messageIsError?'text-red-700':'text-emerald-700')}>{message}</p>}
  </form>
  <div className="mt-8"><div className="flex items-center justify-between"><h3 className="font-bold text-[#111A43]">Submitted monthly receipts</h3><button type="button" onClick={()=>setReload(value=>value+1)} className="text-sm font-semibold text-[#C62839]">Refresh</button></div>
   {receipts.length===0?<p className="mt-3 text-sm text-slate-500">No monthly payment receipts submitted yet.</p>:<ul className="mt-3 space-y-2">{receipts.map(r=><li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm"><span className="min-w-0"><span className="font-semibold capitalize">{r.review_status}</span> · {fees.find(f=>f.id===r.monthly_fee_id)?.billing_month||'Monthly fee'} · {new Date(r.created_at).toLocaleDateString('en-NG')}<p className="break-all text-xs text-slate-500">Reference: {r.id}</p>{r.review_status==='rejected'&&r.rejection_reason&&<p className="mt-2 rounded-lg bg-rose-50 p-2 text-xs leading-5 text-rose-800">Finance feedback: {r.rejection_reason}</p>}</span><button type="button" onClick={()=>void openPreview(r)} disabled={previewLoading===r.id} className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-[#111A43]">{previewLoading===r.id?'Loading…':'Preview receipt'}</button></li>)}</ul>}
  </div>
  {preview&&<div role="dialog" aria-modal="true" aria-label="Receipt preview" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6" onClick={()=>setPreview(null)}><div className="max-h-[92dvh] w-full max-w-4xl overflow-hidden rounded-2xl bg-white p-3" onClick={e=>e.stopPropagation()}><div className="mb-3 flex items-center justify-between gap-3"><strong className="truncate text-sm text-[#111A43]">Receipt · {preview.name}</strong><button type="button" onClick={()=>setPreview(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">Close</button></div>{preview.mime.startsWith("image/")?<img src={preview.url} alt="Private monthly payment receipt" className="max-h-[78dvh] w-full object-contain"/>:<iframe title="Private monthly payment receipt" src={preview.url} className="h-[78dvh] w-full rounded-lg border border-slate-200"/>}</div></div>}
 </section>;
}
