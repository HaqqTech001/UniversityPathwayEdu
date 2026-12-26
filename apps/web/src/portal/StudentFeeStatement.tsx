import {useEffect,useMemo,useState} from 'react';
import {BookOpen,Building2,CalendarDays,CheckCircle2,Clock3,Download,FileText,RefreshCw,AlertCircle,ReceiptText,Search} from 'lucide-react';
import {getStudentToken,useAuth} from '../context/AuthContext';

type Entry={id:string;programme_code:string;status:string;charge:number;paid:number;period:string;dueOn?:string|null;category:'Registration'|'Monthly tuition'};
type Payment={id:string;invoice_id:string;amount_ngn:number;reference:string;recorded_at:string;receipt_number:string;receipt_status:'verified';type:'registration'|'monthly';programme_code?:string;period?:string};
type ApplicationReceipt={id:string;review_status:string;amount_ngn:number|null;created_at:string};
const money=(n:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',minimumFractionDigits:2}).format(n);
const base=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
const escapeHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
const receiptNumber=(p:Payment)=>p.receipt_number;

export default function StudentFeeStatement(){
 const {currentUser}=useAuth();
 const [entries,setEntries]=useState<Entry[]>([]),[payments,setPayments]=useState<Payment[]>([]);
 const [applicationFee,setApplicationFee]=useState<{amount_ngn:number;effective_month:string}|null>(null);
 const [applicationReceipt,setApplicationReceipt]=useState<ApplicationReceipt|null>(null);
 const [loading,setLoading]=useState(true),[error,setError]=useState('');
 const load=async()=>{
  setLoading(true);setError('');
  try{
   const token=getStudentToken();if(!token)throw Error('Sign in to view your statement.');
   const headers={Authorization:'Bearer '+token};
   const [r,m,p,applicationFeeResponse,applicationReceiptsResponse]=await Promise.all([
    fetch(base+'/api/student/finance/registration-invoices',{headers}),
    fetch(base+'/api/student/finance/monthly-fees',{headers}),
    fetch(base+'/api/student/finance/payments',{headers}),
    fetch(base+'/api/student/application-payment/fee',{headers}).catch(()=>null),
    fetch(base+'/api/student/application-payment/receipts',{headers}).catch(()=>null)
   ]);
   if(!r.ok||!m.ok||!p.ok)throw Error('Unable to load your complete fee statement and payment records.');
   const [registration,monthly,ledger]=await Promise.all([r.json(),m.json(),p.json()]);
   const a:Entry[]=(registration.invoices||[]).map((x:any)=>({id:x.id,programme_code:x.programme_code,period:x.academic_session,dueOn:x.due_on||null,charge:Number(x.fee_amount_ngn),paid:Number(x.amount_paid_ngn),status:x.status,category:'Registration'}));
   const b:Entry[]=(monthly.fees||[]).map((x:any)=>({id:x.id,programme_code:x.programme_code,period:x.billing_month,dueOn:x.due_on||null,charge:Number(x.amount_due_ngn),paid:Number(x.amount_paid_ngn),status:x.status,category:'Monthly tuition'}));
   setEntries([...a,...b]);
   setPayments((ledger.payments||[]).filter((x:Payment)=>Number(x.amount_ngn)>0&&x.id&&x.invoice_id&&x.recorded_at&&x.receipt_number&&x.receipt_status==='verified').sort((x:Payment,y:Payment)=>Date.parse(y.recorded_at)-Date.parse(x.recorded_at)));
   if(applicationFeeResponse?.ok){const feeData=await applicationFeeResponse.json().catch(()=>({}));setApplicationFee(feeData.fee&&Number(feeData.fee.amount_ngn)>0?feeData.fee:null);}else setApplicationFee(null);
   if(applicationReceiptsResponse?.ok){const receiptData=await applicationReceiptsResponse.json().catch(()=>({}));const latest=(receiptData.receipts||[]).slice().sort((x:ApplicationReceipt,y:ApplicationReceipt)=>Date.parse(y.created_at)-Date.parse(x.created_at))[0]||null;setApplicationReceipt(latest);}else setApplicationReceipt(null);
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
 const [filter,setFilter]=useState<'all'|'outstanding'|'paid'>('all');
 const [query,setQuery]=useState('');
 const outstanding=Math.max(0,total-paid);
 const progress=total>0?Math.min(100,Math.round((paid/total)*100)):0;
 const groups=useMemo(()=>[
  {key:'Registration' as const,title:'Programme registration',subtitle:'One-time programme and academic-session charges',rows:entries.filter(e=>e.category==='Registration'),accent:'navy'},
  {key:'Monthly tuition' as const,title:'Monthly tuition',subtitle:'Recurring lesson fees and monthly billing',rows:entries.filter(e=>e.category==='Monthly tuition'),accent:'red'}
 ],[entries]);
 const visible=(e:Entry)=>{const balance=Math.max(0,e.charge-e.paid);const status=filter==='all'||(filter==='outstanding'&&balance>0)||(filter==='paid'&&balance===0);return status&&[e.programme_code,e.period,e.status,e.category].join(' ').toLowerCase().includes(query.toLowerCase());};
 return <section className="min-w-0 space-y-5" aria-labelledby="fee-statement-title">
  <div className="relative isolate overflow-hidden rounded-[26px] bg-[#111A43] text-white shadow-[0_20px_55px_rgba(17,26,67,.18)]">
   <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-28 h-80 w-80 rounded-full border border-white/[.09] bg-white/[.025]"/>
   <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 right-1/3 h-72 w-72 rounded-full border border-[#D5A75B]/20"/>
   <div className="relative p-5 sm:p-7">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[.08] px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[.17em] text-[#F1D18E]"><BookOpen size={13}/> Student fee structure</span><h2 id="fee-statement-title" className="mt-4 text-2xl font-black tracking-tight sm:text-3xl">Know what you owe. Track every naira.</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/65">A clear breakdown of charges issued to your programme, what's been recorded as paid, and what remains outstanding.</p></div><button type="button" onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/[.08] px-3 py-2.5 text-xs font-bold text-white hover:bg-white/[.14] disabled:opacity-50"><RefreshCw size={14} className={loading?'animate-spin':''}/> Refresh</button></div>
    <div className="mt-6 grid gap-3 sm:grid-cols-3">
     <div className="rounded-2xl border border-white/10 bg-white/[.07] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-white/55">Total charges</p><p className="mt-2 text-xl font-black tabular-nums sm:text-2xl">{loading?'—':money(total)}</p><p className="mt-1 text-[10px] text-white/45">Invoices issued to you</p></div>
     <div className="rounded-2xl border border-emerald-300/15 bg-emerald-300/[.08] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-emerald-100/65">Verified paid</p><p className="mt-2 text-xl font-black tabular-nums text-emerald-100 sm:text-2xl">{loading?'—':money(paid)}</p><p className="mt-1 text-[10px] text-emerald-100/50">Confirmed by Finance</p></div>
     <div className="rounded-2xl border border-[#e9c77e]/20 bg-[#e9c77e]/[.08] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-[#f1d99f]/70">Outstanding balance</p><p className="mt-2 text-xl font-black tabular-nums text-[#f5d995] sm:text-2xl">{loading?'—':money(outstanding)}</p><p className="mt-1 text-[10px] text-[#f1d99f]/50">Amount remaining</p></div>
    </div>
    <div className="mt-5 rounded-2xl border border-white/10 bg-black/[.12] p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold text-white">Your payment progress</p><p className="mt-1 text-[10px] text-white/50">{loading?'Calculating…':progress+'% of issued charges paid'}</p></div><strong className="text-lg font-black tabular-nums text-[#f1d99f]">{loading?'—':progress+'%'}</strong></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-[#D5A75B] to-emerald-300 transition-all duration-700" style={{width:progress+'%'}}/></div></div>
   </div>
  </div>
  <section className="overflow-hidden rounded-[22px] border border-[#dce5f0] bg-white shadow-sm">
   <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-4 sm:p-5"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#D5A75B]/15 text-[#8A6423]"><FileText size={18}/></span><div><h3 className="text-sm font-black text-[#111A43]">Application fee</h3><p className="mt-1 text-[10px] text-slate-500">Separate from programme registration and monthly tuition charges.</p></div></div>{applicationReceipt&&<span className={'rounded-full px-2.5 py-1 text-[9px] font-extrabold capitalize '+(applicationReceipt.review_status==='verified'?'bg-emerald-50 text-emerald-700':applicationReceipt.review_status==='rejected'?'bg-rose-50 text-rose-700':'bg-amber-50 text-amber-800')}>{applicationReceipt.review_status==='verified'?'Verified':applicationReceipt.review_status==='rejected'?'Rejected':'Under review'}</span>}</div>
   <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5"><div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Official application fee</p><p className="mt-1 text-xl font-black tabular-nums text-[#111A43]">{applicationReceipt&&Number(applicationReceipt.amount_ngn)>0?money(Number(applicationReceipt.amount_ngn)):applicationFee?money(applicationFee.amount_ngn):'Not configured'}</p><p className="mt-1 text-[10px] text-slate-500">{applicationReceipt&&Number(applicationReceipt.amount_ngn)>0?'Amount recorded with your submitted receipt':applicationReceipt?'Historical receipt amount unavailable':applicationFee?'Current official fee · effective '+new Date(applicationFee.effective_month+'T00:00:00').toLocaleDateString('en-NG',{month:'long',year:'numeric'}):'Contact Admissions for the current fee.'}</p></div><div className="max-w-[230px] text-right"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Latest receipt submission</p><p className="mt-1 text-xs font-extrabold text-[#111A43]">{applicationReceipt?new Date(applicationReceipt.created_at).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}):'No submission found'}</p><p className="mt-1 text-[10px] leading-4 text-slate-500">Application fee is tracked separately and does not alter your programme invoice balance.</p></div></div>
  </section>
  <div className="grid gap-3 sm:grid-cols-2">
   <div className="flex items-start gap-3 rounded-2xl border border-[#dce5f0] bg-white p-4"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#111A43]/[.07] text-[#111A43]"><CalendarDays size={18}/></span><div><p className="text-xs font-extrabold text-[#111A43]">Billing clarity</p><p className="mt-1 text-[11px] leading-5 text-slate-500">Each invoice shows its academic session or billing month, due date when supplied, and current balance.</p></div></div>
   <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-emerald-700"><CheckCircle2/></span><div><p className="text-xs font-extrabold text-emerald-900">Finance-verified records</p><p className="mt-1 text-[11px] leading-5 text-emerald-800/80">Only payments approved and recorded by Finance reduce your balance or qualify for an official receipt.</p></div></div>
  </div>
  {error&&<p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-5 text-rose-700"><AlertCircle size={15} className="mt-0.5 shrink-0"/>{error}</p>}
  {loading?<div className="space-y-3" aria-label="Loading fee structure">{[1,2,3].map(n=><div key={n} className="animate-pulse rounded-2xl border border-slate-200 bg-white p-5"><div className="h-3 w-36 rounded bg-slate-100"/><div className="mt-4 h-5 w-52 rounded bg-slate-100"/><div className="mt-4 h-2 rounded bg-slate-100"/></div>)}</div>:!error&&entries.length===0?<div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#F7F8FC] text-slate-400"><FileText size={22}/></span><h3 className="mt-3 text-sm font-extrabold text-[#111A43]">No fee invoices yet</h3><p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-500">When Finance issues a registration or monthly fee invoice to your account, its full breakdown will appear here.</p></div>:!error&&<>
   <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"><div className="flex flex-col gap-3 sm:flex-row sm:items-center"><label className="relative min-w-0 flex-1"><Search/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search programme, period or invoice status…" className="w-full rounded-xl border border-slate-200 bg-[#F7F8FC] py-3 pl-9 pr-3 text-xs outline-none focus:border-[#111A43] focus:ring-2 focus:ring-[#111A43]/10"/></label><div className="flex gap-1 rounded-xl bg-slate-100 p-1">{(['all','outstanding','paid'] as const).map(f=><button key={f} type="button" onClick={()=>setFilter(f)} className={'rounded-lg px-3 py-2 text-[10px] font-bold capitalize '+(filter===f?'bg-white text-[#111A43] shadow-sm':'text-slate-500')}>{f==='all'?'All invoices':f}</button>)}</div></div></div>
   {groups.map(group=>{const rows=group.rows.filter(visible);const groupTotal=group.rows.reduce((n,e)=>n+e.charge,0);const groupPaid=group.rows.reduce((n,e)=>n+e.paid,0);return <section key={group.key} className="overflow-hidden rounded-[22px] border border-slate-200 bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 sm:p-5"><div className="flex items-center gap-3"><span className={'grid h-11 w-11 place-items-center rounded-xl '+(group.accent==='navy'?'bg-[#111A43]/[.07] text-[#111A43]':'bg-[#C62839]/[.07] text-[#C62839]')}>{group.accent==='navy'?<Building2 size={19}/>:<CalendarDays size={19}/>}</span><div><h3 className="text-sm font-black text-[#111A43]">{group.title}</h3><p className="mt-1 text-[10px] text-slate-500">{group.subtitle}</p></div></div><div className="text-right"><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">{group.rows.length} invoice{group.rows.length===1?'':'s'}</p><p className="mt-1 text-sm font-black tabular-nums text-[#111A43]">{money(groupTotal)}</p><p className="text-[10px] text-emerald-700">{money(groupPaid)} paid</p></div></div>
    <div className="divide-y divide-slate-100">{rows.length===0?<p className="p-5 text-xs text-slate-500">{group.rows.length?'No invoices match your current filter.':'No invoices in this fee category have been issued.'}</p>:rows.map(e=>{const balance=Math.max(0,e.charge-e.paid);const pct=e.charge>0?Math.min(100,Math.round(e.paid/e.charge*100)):0;return <article key={e.id} className="p-4 transition hover:bg-[#fafbfe] sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-extrabold text-[#111A43]">{e.programme_code}</p><p className="mt-1 text-xs text-slate-500">{e.period}</p>{e.dueOn&&<p className="mt-1 inline-flex items-center gap-1 text-[10px] text-slate-400"><Clock3 size={11}/> Due {new Date(e.dueOn+'T00:00:00').toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'})}</p>}</div><span className={'rounded-full px-2.5 py-1 text-[9px] font-extrabold capitalize '+(balance===0?'bg-emerald-50 text-emerald-700':e.paid>0?'bg-amber-50 text-amber-800':'bg-rose-50 text-rose-700')}>{balance===0?'Paid':e.paid>0?'Part payment':'Outstanding'}</span></div><div className="mt-4 grid grid-cols-3 gap-2 sm:gap-4"><div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Invoice total</p><p className="mt-1 break-words text-xs font-extrabold text-[#111A43]">{money(e.charge)}</p></div><div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Verified paid</p><p className="mt-1 break-words text-xs font-extrabold text-emerald-700">{money(e.paid)}</p></div><div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Balance due</p><p className="mt-1 break-words text-xs font-black text-[#C62839]">{money(balance)}</p></div></div><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={'h-full rounded-full '+(balance===0?'bg-emerald-500':'bg-[#D5A75B]')} style={{width:pct+'%'}}/></div></article>})}</div>
   </section>})}
   <section className="overflow-hidden rounded-[22px] border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-100 p-4 sm:p-5"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><ReceiptText size={18}/></span><div><h3 className="text-sm font-black text-[#111A43]">Official payment receipts</h3><p className="mt-1 text-[10px] text-slate-500">Printable receipts for payments verified and recorded by Finance.</p></div></div></div>{payments.length===0?<p className="p-5 text-xs text-slate-500">No verified payment receipts are available yet.</p>:<div className="divide-y divide-slate-100">{payments.map(p=>{const invoice=entries.find(e=>e.id===p.invoice_id);return <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5"><div className="flex min-w-0 items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#F7F8FC] text-[#111A43]"><ReceiptText size={16}/></span><div className="min-w-0"><p className="text-xs font-extrabold text-[#111A43]">{money(Number(p.amount_ngn))} · {p.programme_code||invoice?.programme_code||'Programme fee'}</p><p className="mt-1 text-[10px] text-slate-500">{new Date(p.recorded_at).toLocaleDateString('en-NG')} · Receipt {receiptNumber(p)}</p><p className="mt-1 break-all font-mono text-[9px] text-slate-400">Reference: {p.reference||'—'}</p></div></div><button type="button" onClick={()=>printReceipt(p)} disabled={!invoice} className="inline-flex items-center gap-2 rounded-xl bg-[#111A43] px-3 py-2.5 text-[10px] font-extrabold text-white disabled:opacity-40"><Download size={13}/> Print / Save PDF</button></div>})}</div>}</section>
  </>}
 </section>;
