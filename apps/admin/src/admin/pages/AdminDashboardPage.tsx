import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowUpRight, ChevronLeft, ChevronRight, ClipboardCheck, FileText, Users } from 'lucide-react';
import { AdminTabId } from '../types';

interface Metrics { total:number; students:number; submitted:number; under_review:number; action_required:number }
interface Activity { id:string; title:string; body:string; created_at:string; status?:string; reference_number?:string }
interface Props { onNavigateTab?: (tab:AdminTabId)=>void; permissions?:string[] }
const apiBase=(import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\\/$/,'');
const notify = (message:string) => window.dispatchEvent(new CustomEvent('upec-admin-toast',{detail:{message,kind:'error'}}));

export default function AdminDashboardPage({onNavigateTab=()=>{},permissions=[]}:Props) {
  const [metrics,setMetrics]=useState<Metrics|null>(null);
  const [activities,setActivities]=useState<Activity[]>([]);
  const [loading,setLoading]=useState(true);
  const [activityLoading,setActivityLoading]=useState(true);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  const [slide,setSlide]=useState(0);

  useEffect(()=>{
    const token=sessionStorage.getItem('upec_admin_session');
    if(!token){setError('Please sign in again to load dashboard data.');setLoading(false);setActivityLoading(false);return;}
    const controller=new AbortController();
    setLoading(true);setError('');
    fetch(apiBase+'/api/staff/applications/metrics',{headers:{Authorization:'Bearer '+token},signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load dashboard metrics.');return data;})
      .then(data=>{if(!controller.signal.aborted)setMetrics(data);})
      .catch(reason=>{if(!controller.signal.aborted){setMetrics(null);setError(reason instanceof Error?reason.message:'Dashboard data unavailable.');notify(reason instanceof Error?reason.message:'Dashboard data unavailable.');}})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    if(permissions.includes('applications.read')){
      setActivityLoading(true);
      fetch(apiBase+'/api/staff/activity?limit=5',{headers:{Authorization:'Bearer '+token},signal:controller.signal})
        .then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Recent applications unavailable.');return data;})
        .then(data=>{if(!controller.signal.aborted)setActivities(Array.isArray(data.activities)?data.activities:[]);})
        .catch(()=>{if(!controller.signal.aborted)setActivities([]);})
        .finally(()=>{if(!controller.signal.aborted)setActivityLoading(false);});
    }else{setActivities([]);setActivityLoading(false);}
    return()=>controller.abort();
  },[retry,permissions.join('|')]);

  const values=useMemo(()=>[
    {label:'Submitted',value:metrics?.submitted??0,color:'#111A43'},
    {label:'Under review',value:metrics?.under_review??0,color:'#D5A75B'},
    {label:'Action required',value:metrics?.action_required??0,color:'#C62839'}
  ],[metrics]);
  const maxCount=Math.max(1,...values.map(item=>item.value));
  const total=metrics?.total??0;
  const observation=useMemo(()=>{
    if(loading)return 'Loading live application observations…';
    if(error||!metrics)return 'Live observations are unavailable until dashboard data reconnects.';
    const notes:string[]=[];
    if(metrics.action_required>0)notes.push(`${metrics.action_required.toLocaleString('en-NG')} application(s) currently require staff attention.`);
    if(metrics.under_review>0)notes.push(`${metrics.under_review.toLocaleString('en-NG')} application(s) remain under review.`);
    if(metrics.submitted>0)notes.push(`${metrics.submitted.toLocaleString('en-NG')} submitted application(s) are in the current pipeline.`);
    if(!total)notes.push('No application records are currently reported by the live metrics endpoint.');
    if(metrics.students===0&&total>0)notes.push('Applications are present, but no student-account total is currently reported.');
    return notes.join(' ')||'No outstanding application workload is indicated by the current live metrics.';
  },[loading,error,metrics,total]);

  const nextSlide=()=>setSlide(current=>(current+1)%3);
  const previousSlide=()=>setSlide(current=>(current+2)%3);
  const format=(value:number|undefined)=>loading?'—':typeof value==='number'?value.toLocaleString('en-NG'):'—';

  return <div className="flex min-h-0 flex-col gap-4 lg:h-full lg:overflow-auto">
    <header className="flex shrink-0 items-center justify-between gap-3">
      <div className="min-w-0"><h1 className="text-xl font-extrabold leading-tight text-[#111A43] sm:text-2xl">Dashboard</h1><p className="text-[11px] text-slate-500 sm:text-xs">Live operational overview and observations</p></div>
    </header>
    {error&&<div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"><span>{error}</span><button type="button" onClick={()=>setRetry(n=>n+1)} className="shrink-0 font-bold underline">Retry</button></div>}
    <section aria-label="Key statistics" className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-4">
      {[
        {label:'Student accounts',value:metrics?.students,icon:Users},
        {label:'Applications',value:metrics?.total,icon:FileText},
        {label:'Under review',value:metrics?.under_review,icon:ClipboardCheck},
        {label:'Action required',value:metrics?.action_required,icon:AlertCircle}
      ].map(({label,value,icon:Icon})=><div key={label} className="flex min-h-[76px] min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
        <div className="min-w-0"><p className="text-xl font-extrabold leading-tight tabular-nums text-[#111A43]">{format(value)}</p><p className="mt-1 text-[11px] font-medium leading-tight text-slate-600">{label}</p></div><Icon size={19} className="shrink-0 text-[#C62839]"/>
      </div>)}
    </section>

    <section aria-label="Dashboard insights carousel" className="relative min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
        <div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#C62839]">Live insights</p><h2 className="text-sm font-extrabold text-[#111A43]">{['Application overview','Application pipeline','Observations'][slide]}</h2></div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold tabular-nums text-slate-400">{slide+1} / 3</span>
          <button type="button" onClick={previousSlide} aria-label="Previous dashboard insight" className="rounded-full border border-slate-200 p-2 text-[#111A43] transition hover:border-[#C62839] hover:text-[#C62839]"><ChevronLeft size={16}/></button>
          <button type="button" onClick={nextSlide} aria-label="Next dashboard insight" className="rounded-full border border-slate-200 p-2 text-[#111A43] transition hover:border-[#C62839] hover:text-[#C62839]"><ChevronRight size={16}/></button>
        </div>
      </div>
      <div className="min-h-[220px] p-4 sm:min-h-[238px] sm:p-5">
        {slide===0&&<div className="grid h-full grid-cols-1 items-center gap-5 md:grid-cols-[0.8fr_1.2fr]">
          <div><p className="text-xs font-medium text-slate-500">Total applications</p><p className="mt-1 text-4xl font-black tracking-tight text-[#111A43] tabular-nums">{format(metrics?.total)}</p><p className="mt-2 text-xs leading-relaxed text-slate-500">Current application volume reported by the staff metrics service.</p></div>
          <div className="flex h-36 items-end justify-around gap-5 rounded-xl bg-slate-50 px-5 pb-3 pt-4">
            {values.map(item=><div key={item.label} className="flex h-full flex-1 flex-col items-center justify-end gap-2"><div className="flex h-full w-full items-end justify-center"><div className="w-full max-w-16 rounded-t-lg transition-all duration-500" style={{height:loading?'0%':`${Math.max(item.value>0?7:0,item.value/maxCount*100)}%`,backgroundColor:item.color}}/></div><span className="text-center text-[10px] font-semibold text-slate-500">{item.label}</span><strong className="text-xs tabular-nums text-[#111A43]">{format(item.value)}</strong></div>)}
          </div>
        </div>}
        {slide===1&&<div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-xs text-slate-500">Live status distribution</p><p className="text-2xl font-extrabold text-[#111A43] tabular-nums">{format(total)} <span className="text-xs font-medium text-slate-400">applications</span></p></div><p className="text-[10px] text-slate-400">Values from current application metrics</p></div>
          <div className="space-y-4">{values.map(item=><div key={item.label}><div className="mb-1.5 flex items-center justify-between text-xs"><span className="font-semibold text-slate-600">{item.label}</span><strong className="tabular-nums text-[#111A43]">{format(item.value)}</strong></div><div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full transition-all duration-500" style={{width:loading?'0%':`${Math.min(100,total?item.value/Math.max(total,1)*100:0)}%`,backgroundColor:item.color}}/></div></div>)}</div>
        </div>}
        {slide===2&&<div className="grid h-full grid-cols-1 items-start gap-4 md:grid-cols-[1fr_0.8fr]">
          <div><p className="text-xs font-bold uppercase tracking-wider text-[#C62839]">Operational observation</p><p className="mt-2 max-w-2xl text-sm leading-7 text-slate-700">{observation}</p><p className="mt-3 text-[10px] text-slate-400">Generated from live application metrics; no estimated or sample figures are used.</p></div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-semibold text-slate-500">Students</p><p className="mt-1 text-2xl font-extrabold text-[#111A43] tabular-nums">{format(metrics?.students)}</p></div>
            <div className="rounded-xl bg-rose-50 p-3"><p className="text-[10px] font-semibold text-rose-700">Needs attention</p><p className="mt-1 text-2xl font-extrabold text-rose-800 tabular-nums">{format(metrics?.action_required)}</p></div>
            <div className="col-span-2 rounded-xl border border-slate-100 p-3"><p className="text-[10px] font-semibold text-slate-500">Recent application activity</p><p className="mt-1 text-xs text-slate-700">{activityLoading?'Loading recent activity…':activities.length?`${activities.length} recent activity record(s) loaded.`:'No recent activity records available.'}</p></div>
          </div>
        </div>}
      </div>
      <div className="flex items-center justify-center gap-1.5 pb-3">{[0,1,2].map(index=><button key={index} type="button" onClick={()=>setSlide(index)} aria-label={`Show insight ${index+1}`} className={`h-1.5 rounded-full transition-all ${slide===index?'w-6 bg-[#C62839]':'w-1.5 bg-slate-300 hover:bg-slate-400'}`}/>)}</div>
    </section>

    {permissions.includes('applications.read')&&<section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-2"><div><h2 className="text-sm font-bold text-[#111A43]">Recent applications</h2><p className="text-[11px] text-slate-500">Latest application submissions and status updates</p></div><button type="button" onClick={()=>onNavigateTab('students')} className="shrink-0 text-xs font-semibold text-[#C62839]">View all <ArrowUpRight size={12} className="inline"/></button></div>
      {activityLoading?<div className="space-y-2" aria-label="Loading recent applications">{[0,1,2].map(i=><div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100"/>)}</div>:activities.length?<div className="divide-y divide-slate-100">{activities.map(item=><button key={item.id} type="button" onClick={()=>onNavigateTab('students')} className="flex w-full min-w-0 items-center justify-between gap-3 py-2 text-left hover:bg-slate-50"><span className="min-w-0"><span className="block truncate text-xs font-semibold capitalize text-[#111A43]">{item.title}</span><span className="mt-0.5 block truncate text-[11px] text-slate-500">{item.body}</span></span><span className="shrink-0 text-[10px] text-slate-400">{item.created_at?new Date(item.created_at).toLocaleDateString('en-NG',{day:'numeric',month:'short'}):'—'}</span></button>)}</div>:<p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">No application records are available yet.</p>}
    </section>}
  </div>;
}
