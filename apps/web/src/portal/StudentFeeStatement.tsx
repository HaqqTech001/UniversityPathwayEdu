import {useEffect,useState} from 'react';
import {getStudentToken,useAuth} from '../context/AuthContext';

type Entry={id:string;programme_code:string;status:string;charge:number;paid:number;period:string;dueOn?:string|null;category:'Registration'|'Monthly tuition'};
type Payment={id:string;invoice_id:string;amount_ngn:number;reference:string;recorded_at:string;receipt_number:string;receipt_status:'verified';type:'registration'|'monthly';programme_code?:string;period?:string};
const money=(n:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',minimumFractionDigits:2}).format(n);
const base=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
const escapeHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
const receiptNumber=(p:Payment)=>p.receipt_number;

export default function StudentFeeStatement(){
 const {currentUser}=useAuth();
 const [entries,setEntries]=useState<Entry[]>([]),[payments,setPayments]=useState<Payment[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState('');
 const load=async()=>{
  setLoading(true);setError('');
  try{
   const token=getStudentToken();if(!token)throw Error('Sign in to view your statement.');
   const headers={Authorization:'Bearer '+token};
   const [r,m,p]=await Promise.all([
    fetch(base+'/api/student/finance/registration-invoices',{headers}),
    fetch(base+'/api/student/finance/monthly-fees',{headers}),
    fetch(base+'/api/student/finance/payments',{headers})
   ]);
   if(!r.ok||!m.ok||!p.ok)throw Error('Unable to load your complete fee statement and payment records.');
   const [registration,monthly,ledger]=await Promise.all([r.json(),m.json(),p.json()]);
   const a:Entry[]=(registration.invoices||[]).map((x:any)=>({id:x.id,programme_code:x.programme_code,period:x.academic_session,dueOn:x.due_on||null,charge:Number(x.fee_amount_ngn),paid:Number(x.amount_paid_ngn),status:x.status,category:'Registration'}));
   const b:Entry[]=(monthly.fees||[]).map((x:any)=>({id:x.id,programme_code:x.programme_code,period:x.billing_month,dueOn:x.due_on||null,charge:Number(x.amount_due_ngn),paid:Number(x.amount_paid_ngn),status:x.status,category:'Monthly tuition'}));
   setEntries([...a,...b]);
   setPayments((ledger.payments||[]).filter((x:Payment)=>Number(x.amount_ngn)>0&&x.id&&x.invoice_id&&x.recorded_at&&x.receipt_number&&x.receipt_status==='verified').sort((x:Payment,y:Payment)=>Date.parse(y.recorded_at)-Date.parse(x.recorded_at)));
  }catch(e){setError(e instanceof Error?e.message:'Unable to load statement.');}finally{setLoading(false);}
 };
 useEffect(()=>{void load();},[]);
 const total=entries.reduce((n,x)=>n+x.charge,0),paid=entries.reduce((n,x)=>n+x.paid,0);
 const printReceipt=async(payment:Payment)=>{
  const invoice=entries.find(e=>e.id===payment.invoice_id);
  if(!invoice)return;
  // Open synchronously within the tap so mobile browsers do not block the print window.
  const popup=window.open('','_blank');
  if(!popup){setError('Allow pop-ups for this site to print or save your receipt as PDF.');return;}
  // Re-check the payment against the authenticated server ledger immediately before printing.
  try{
   const token=getStudentToken();
   if(!token)throw Error('Your session has expired. Sign in again to verify this payment.');
   const verification=await fetch(base+'/api/student/finance/payments/'+encodeURIComponent(payment.id)+'/verify',{headers:{Authorization:'Bearer '+token}});
   const result=await verification.json();
   if(!verification.ok||result.verified!==true||result.receipt_number!==payment.receipt_number)throw Error(result.error||'This payment could not be verified. No receipt was generated.');
  }catch(e){
   popup.close();
   setError(e instanceof Error?e.message:'Unable to verify this payment. No receipt was generated.');
   return;
  }
  // Historical balances cannot be reconstructed reliably when ledger timestamps tie.
  // Show the authoritative current invoice balance instead of inventing a historical snapshot.
  const balance=Math.max(0,invoice.charge-invoice.paid);
  const recordedAt=new Date(payment.recorded_at);
  const studentName=currentUser?.fullName||'Student';
  const studentId=currentUser?.studentId||currentUser?.regNumber||'—';
  const applicationNo=currentUser?.application?.referenceNumber||'—';
  const address=currentUser?.biodata?.address||'—';
  const phone=currentUser?.phone||'—';
  const logo=window.location.origin+'/images/pathway-logos/pathway-header.png';
  const html='<!doctype html><html><head><meta charset="utf-8"><title>'+escapeHtml(receiptNumber(payment))+'</title><style>'+
   '@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#18234a;margin:0;font-size:12px}.sheet{max-width:190mm;margin:0 auto;border:1px solid #d7deed;padding:9mm}.brand{display:flex;align-items:center;gap:14px;border-bottom:4px solid #315fba;padding-bottom:12px}.brand img{width:105px;height:72px;object-fit:contain}.brand h1{font-size:23px;line-height:1.05;margin:0;color:#111a43}.brand h2{font-size:17px;margin:3px 0;color:#315fba}.tag{font-size:11px;font-weight:bold;letter-spacing:1px;color:#53658f}.contacts{display:flex;justify-content:space-between;gap:12px;margin:12px 0 18px;color:#42547f;font-size:11px}.title{background:#315fba;color:white;text-align:center;font-weight:bold;font-size:17px;padding:9px;letter-spacing:.5px}.meta{display:flex;justify-content:space-between;margin:13px 0}.row{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:12px 0}.field{border-bottom:1px solid #9aa8c5;padding:7px 0;min-height:28px}.field b{color:#53658f;font-size:10px;text-transform:uppercase;display:block;margin-bottom:4px}.section{margin-top:18px;font-weight:bold;background:#eaf0ff;padding:8px;color:#315fba}.fees{width:100%;border-collapse:collapse;margin-top:8px}.fees th,.fees td{border:1px solid #b9c5dc;padding:9px;text-align:left}.fees th{background:#f1f4fa}.totals{margin:14px 0 0 auto;width:58%;border-collapse:collapse}.totals td{border:1px solid #b9c5dc;padding:8px}.totals td:last-child{text-align:right;font-weight:bold}.foot{margin-top:25px;border-top:1px solid #d7deed;padding-top:12px;display:flex;justify-content:space-between;gap:15px}.note{margin-top:18px;font-size:10px;color:#647394;text-align:center}.paid{color:#187448;font-weight:bold}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}.sheet{border:0}}</style></head><body><main class="sheet">'+
   '<header class="brand"><img src="'+escapeHtml(logo)+'" alt="University Pathway logo"><div><h1>UNIVERSITY PATHWAY</h1><h2>EDUCATIONAL CONSULT</h2><div class="tag">... the fastest route to university</div></div></header>'+
   '<div class="contacts"><div>Ola-Iya Street, Along Montessori College Road,<br>Opp. 2nd Gate Sawmill Garage, Ilorin, Kwara State.</div><div><b>09133903600<br>08057006183<br>07040443386</b></div></div>'+
   '<div class="title">STUDENT FEES RECEIPT</div><div class="meta"><span><b>Receipt No:</b> '+escapeHtml(receiptNumber(payment))+'</span><span><b>Date:</b> '+escapeHtml(recordedAt.toLocaleDateString('en-NG'))+'</span></div>'+
   '<div class="row"><div class="field"><b>Received from</b>'+escapeHtml(studentName)+'</div><div class="field"><b>Payment received by</b>University Pathway Educational Consult</div></div>'+
   '<div class="row"><div class="field"><b>Student ID</b>'+escapeHtml(studentId)+'</div><div class="field"><b>Application No.</b>'+escapeHtml(applicationNo)+'</div></div>'+
   '<div class="row"><div class="field"><b>Programme of study</b>'+escapeHtml(payment.programme_code||invoice.programme_code)+'</div><div class="field"><b>Academic period</b>'+escapeHtml(payment.period||invoice.period)+'</div></div>'+
   '<div class="row"><div class="field"><b>Home address</b>'+escapeHtml(address)+'</div><div class="field"><b>Phone number</b>'+escapeHtml(phone)+'</div></div>'+
   '<div class="row"><div class="field"><b>Payment reference</b>'+escapeHtml(payment.reference||'—')+'</div><div class="field"><b>Payment channel</b>Verified payment recorded by Finance</div></div>'+
   '<div class="section">SCHEDULE OF FEES PAYMENT DESCRIPTION</div><table class="fees"><thead><tr><th>Description</th><th>Amount (₦)</th></tr></thead><tbody><tr><td>'+escapeHtml(invoice.category==='Registration'?'Programme registration fee':'Monthly lesson fee')+' — '+escapeHtml(payment.period||invoice.period)+'</td><td>'+Number(payment.amount_ngn).toLocaleString('en-NG',{minimumFractionDigits:2})+'</td></tr></tbody></table>'+
   '<table class="totals"><tr><td>Total Amount Due</td><td>'+money(invoice.charge)+'</td></tr><tr><td>Amount Received (this receipt)</td><td>'+money(Number(payment.amount_ngn))+'</td></tr><tr><td>Current Outstanding Balance</td><td>'+money(balance)+'</td></tr></table>'+
   '<div class="foot"><div><b>Received by</b><br>University Pathway Accounts Office<br><span class="paid">PAYMENT VERIFIED</span></div><div><b>Student signature</b><br>________________________</div></div>'+
   '<p class="note">This digitally generated receipt confirms only the verified payment recorded above. Keep the receipt number and payment reference for your records.</p></main><script>window.onload=function(){setTimeout(function(){window.print()},300)};</script></body></html>';
  popup.document.open();popup.document.write(html);popup.document.close();
 };
 return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="fee-statement-title">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-[#C62839]">STUDENT FINANCE</p><h2 id="fee-statement-title" className="mt-1 text-xl font-extrabold text-[#111A43]">Fee structure & statement</h2><p className="mt-2 text-sm text-slate-600">Understand your issued programme charges, billing periods and balances, then print receipts for payments verified by Finance.</p></div><div className="flex gap-2 print:hidden"><button type="button" onClick={()=>void load()} disabled={loading} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-[#111A43]">{loading?'Loading…':'Refresh'}</button></div></div>
  <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Only payments independently verified and entered in the University's payment ledger can generate an official receipt. Uploaded evidence alone is not a payment receipt.</p>
  {error&&<p role="alert" className="mt-4 text-red-700">{error}</p>}
  {loading?<p className="mt-5">Loading your statement…</p>:!error&&entries.length===0?<p className="mt-5 text-slate-600">No invoices have been issued to your account.</p>:!error&&<><div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">{[['Total billed',total],['Payments recorded',paid],['Outstanding',Math.max(0,total-paid)]].map(([label,n])=><div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-lg font-extrabold tabular-nums text-[#111A43]">{money(Number(n))}</p></div>)}</div>
  {(['Registration','Monthly lessons'] as const).map(category=>{const rows=entries.filter(e=>e.category===category);return <div key={category} className="mt-7"><div className="mb-3 flex items-center justify-between gap-3"><h3 className="text-sm font-extrabold text-[#111A43]">{category}</h3><span className="text-[10px] font-semibold text-slate-400">{rows.length} {rows.length===1?'invoice':'invoices'}</span></div>{rows.length===0?<p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">No {category.toLowerCase()} invoices.</p>:<div className="space-y-3">{rows.map(e=>{const balance=Math.max(0,e.charge-e.paid);return <article key={e.id} className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-extrabold text-[#111A43]">{e.programme_code}</p><p className="mt-1 text-xs text-slate-500">{e.period}</p>{e.dueOn&&<p className="mt-1 text-[11px] text-slate-400">Due {new Date(e.dueOn+'T00:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'})}</p>}</div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold capitalize text-slate-700">{e.status.replaceAll('_',' ')}</span></div><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3"><div><p className="text-[10px] font-semibold uppercase text-slate-400">Billed</p><p className="mt-1 text-sm font-bold text-[#111A43]">{money(e.charge)}</p></div><div><p className="text-[10px] font-semibold uppercase text-slate-400">Paid</p><p className="mt-1 text-sm font-bold text-emerald-700">{money(e.paid)}</p></div><div className="col-span-2 border-t border-slate-100 pt-3 sm:col-span-1 sm:border-0 sm:pt-0"><p className="text-[10px] font-semibold uppercase text-slate-400">Balance</p><p className="mt-1 text-sm font-extrabold text-[#C62839]">{money(balance)}</p></div></div></article>})}</div>}</div>})}
  <div className="mt-8"><h3 className="text-sm font-extrabold text-[#111A43]">Verified payment receipts</h3><p className="mt-1 text-xs text-slate-500">Each verified payment has its own receipt. Select Print / Save PDF to keep a copy.</p>
   {payments.length===0?<p className="mt-3 rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">No verified payments have been recorded yet.</p>:<div className="mt-3 space-y-3">{payments.map(p=>{const invoice=entries.find(e=>e.id===p.invoice_id);return <article key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"><div className="min-w-0"><p className="text-sm font-bold text-[#111A43]">{money(Number(p.amount_ngn))} · {p.programme_code||invoice?.programme_code||'Programme fee'}</p><p className="mt-1 text-xs text-slate-500">{new Date(p.recorded_at).toLocaleString('en-NG')} · {p.type==='registration'?'Registration':'Monthly lesson'}</p><p className="mt-1 break-all text-[11px] text-slate-500">Receipt: {receiptNumber(p)} · Ref: {p.reference||'—'}</p></div><button type="button" onClick={()=>printReceipt(p)} disabled={!invoice} className="shrink-0 rounded-lg bg-[#111A43] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Print / Save PDF</button></article>})}</div>}
  </div></>}
 </section>;
}
