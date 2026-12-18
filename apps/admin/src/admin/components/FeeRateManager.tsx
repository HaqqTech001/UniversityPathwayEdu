import { startUpecProcessing } from '../../utils/upecProcessing';
import React, {useEffect,useState} from 'react';
import FinanceActionModal from './FinanceActionModal';

type FeeType='monthly'|'registration';
type Rate={id:string;programme_code:string;delivery_mode?:string;study_track?:string;effective_month:string;monthly_amount_ngn?:number;amount_ngn?:number};
const root=(import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'');
const path=(type:FeeType)=>root+'/api/staff/finance/'+(type==='monthly'?'programme-rates':'registration-rates');
const auth=()=>({Authorization:'Bearer '+sessionStorage.getItem('upec_admin_session')});
async function parse(response:Response){const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed.');return data;}
const currency=(n:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(n);

export default function FeeRateManager(){
  const [type,setType]=useState<FeeType>('monthly');
  const [rates,setRates]=useState<Rate[]>([]);
  const [programme,setProgramme]=useState('OLEVEL');
  const [deliveryMode,setDeliveryMode]=useState('full_time');
  const [studyTrack,setStudyTrack]=useState('all');
  const [amount,setAmount]=useState('');
  const [month,setMonth]=useState(()=>new Date().toISOString().slice(0,7));
  const [loading,setLoading]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [reload,setReload]=useState(0);
  const [createOpen,setCreateOpen]=useState(false);
  useEffect(()=>{const refresh=()=>setReload(value=>value+1);window.addEventListener('upec-admin-refresh-active-module',refresh);return()=>window.removeEventListener('upec-admin-refresh-active-module',refresh);},[]);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setRates([]);setError('');
    parseRequest();
    async function parseRequest(){
      try{const data=await parse(await fetch(path(type),{headers:auth(),signal:controller.signal}));if(!controller.signal.aborted)setRates(data.rates||[]);}
      catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Unable to load fee rates.');}
      finally{if(!controller.signal.aborted)setLoading(false);}
    }
    return()=>controller.abort();
  },[type,reload]);
  const save=async(event:React.FormEvent)=>{
    event.preventDefault();
    const value=Number(amount);
    if(!amount.trim()||!Number.isFinite(value)||value<0||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)){setError('Enter a valid fee and effective month.');return;}

    const processing=startUpecProcessing('Saving the programme fee schedule…');setSaving(true);setError('');setNotice('');
    try{
      const data=await parse(await fetch(path(type),{method:'POST',headers:{...auth(),'Content-Type':'application/json'},
        body:JSON.stringify({programmeCode:programme,effectiveMonth:month+'-01',...(type==='monthly'?{monthlyAmountNgn:value,deliveryMode,studyTrack}:{amountNgn:value})})}));
      setNotice(type==='monthly'?(data.notificationError?'Fee saved, but notification delivery reported an error.':'Monthly fee saved. Check notification delivery separately.'):'Registration fee saved.');
      setAmount('');setReload(n=>n+1);return true;
    }catch(e){setError(e instanceof Error?e.message:'Unable to save fee.');return false;}
    finally{setSaving(false);processing.end();}
  };
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
    <div><h2 className="text-lg font-bold text-[#111A43]">Programme fee management</h2><p className="text-xs text-slate-500">Manage approved monthly rates by programme, delivery schedule and study track. A-Level tuition remains unpublished until management approves it.</p></div>
    <div className="flex gap-2">{(['monthly','registration'] as const).map(item=><button type="button" key={item} onClick={()=>setType(item)} className={'rounded-lg px-3 py-2 text-xs font-bold '+(type===item?'bg-[#111A43] text-white':'border border-slate-200')}>{item==='monthly'?'Monthly lessons':'Registration'}</button>)}</div>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"><div><p className="text-sm font-bold text-[#111A43]">Fee schedule</p><p className="mt-1 text-xs text-slate-500">Add a new effective-dated rate. Existing fee history is preserved.</p></div><button type="button" onClick={()=>setCreateOpen(true)} className="rounded-xl bg-[#111A43] px-4 py-2.5 text-sm font-bold text-white">Create fee rate</button></div>
    <FinanceActionModal open={createOpen} title="Create programme fee" description="Set the amount and the month the new rate becomes effective." onClose={()=>setCreateOpen(false)} cancelLabel="Cancel"><form onSubmit={async e=>{if(await save(e))setCreateOpen(false);}} className="grid grid-cols-1 gap-4 sm:grid-cols-2"><label className="text-xs font-semibold">Programme<select value={programme} onChange={e=>setProgramme(e.target.value)} className="mt-1 block w-full rounded-xl border p-3">{(type==='monthly'?[{code:'OLEVEL',label:'O’Level Coaching'},{code:'JAMB',label:'JAMB Coaching'}]:[{code:'ALEVEL',label:'A-Level Coaching'},{code:'JAMB',label:'JAMB Coaching'},{code:'OLEVEL',label:'O’Level Coaching'}]).map(item=><option key={item.code} value={item.code}>{item.label}</option>)}</select></label>{type==='monthly'&&<><label className="text-xs font-semibold">Delivery schedule<select value={deliveryMode} onChange={e=>{setDeliveryMode(e.target.value);setStudyTrack('all');}} className="mt-1 block w-full rounded-xl border p-3"><option value="full_time">Full-Time (8:00 a.m. – 6:00 p.m.)</option><option value="after_school">After-School (4:00 p.m. – 6:00 p.m.)</option></select></label>{programme==='OLEVEL'&&<label className="text-xs font-semibold">Study track<select value={studyTrack} onChange={e=>setStudyTrack(e.target.value)} className="mt-1 block w-full rounded-xl border p-3">{(deliveryMode==='full_time'?[['science','Science'],['arts','Arts'],['social_science','Social Science']]:[['all','All tracks']]).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>}</>}
      <label className="text-xs font-semibold">Amount (NGN)<input type="number" min="0" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)} className="mt-1 block w-full rounded-xl border p-3" placeholder={type==='monthly'?'50000':'15000'}/></label><label className="text-xs font-semibold sm:col-span-2">Effective month<input type="month" required value={month} onChange={e=>setMonth(e.target.value)} className="mt-1 block w-full rounded-xl border p-3"/></label><button type="submit" disabled={saving} className="rounded-xl bg-[#111A43] px-4 py-3 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2">{saving?'Saving…':'Save fee rate'}</button></form></FinanceActionModal>
    {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
    {notice&&<p role="status" className="text-sm text-emerald-700">{notice}</p>}
    {loading?<p className="text-sm">Loading rates…</p>:rates.length===0?<p className="text-sm text-slate-500">No configured rates found.</p>:<>
      <div className="grid gap-2 sm:hidden">{rates.map(rate=><article key={rate.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"><div><p className="text-sm font-bold text-[#111A43]">{rate.programme_code==='OLEVEL'?'SSCE Coaching':rate.programme_code==='JAMB'?'UTME Coaching':rate.programme_code==='APPLICATION'?'Application Fee':rate.programme_code}</p><p className="text-[11px] text-slate-500">{type==='monthly'?[rate.delivery_mode||'all',rate.study_track||'all'].join(' · '):'One-time application charge'}</p><p className="mt-1 text-[11px] text-slate-500">Effective {rate.effective_month}</p></div><p className="text-right text-sm font-extrabold tabular-nums text-[#111A43]">{currency(type==='monthly'?rate.monthly_amount_ngn??0:rate.amount_ngn??0)}</p></article>)}</div>
      <div className="hidden overflow-x-auto sm:block"><table className="w-full text-left text-xs"><thead><tr className="border-b"><th className="p-2">Programme</th>{type==='monthly'&&<><th className="p-2">Schedule</th><th className="p-2">Track</th></>}<th className="p-2">Amount</th><th className="p-2">Effective month</th></tr></thead><tbody>{rates.map(rate=><tr key={rate.id} className="border-b"><td className="p-2 font-bold">{rate.programme_code==='OLEVEL'?'SSCE Coaching':rate.programme_code==='JAMB'?'UTME Coaching':rate.programme_code==='APPLICATION'?'Application Fee':rate.programme_code}</td>{type==='monthly'&&<><td className="p-2">{rate.delivery_mode||'all'}</td><td className="p-2">{rate.study_track||'all'}</td></>}<td className="p-2">{currency(type==='monthly'?rate.monthly_amount_ngn??0:rate.amount_ngn??0)}</td><td className="p-2">{rate.effective_month}</td></tr>)}</tbody></table></div>
    </>}
  </section>;
}
