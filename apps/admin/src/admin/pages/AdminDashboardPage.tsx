import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowUpRight, ChevronLeft, ChevronRight, ClipboardCheck, GraduationCap, Wallet, Users } from 'lucide-react';
import { AdminTabId } from '../types';

type Point={month:string;value:number;attempts?:number};
interface Analytics {
  months:{key:string;label:string}[];
  series:{enrolments:Point[];feeCollections:Point[];attendance:Point[];cbt:Point[]};
  availability:{enrolments:boolean;feeCollections:boolean;attendance:boolean;cbt:boolean};
  summary:{students:number|null;totalFeesCollected:number|null;attendanceRate:number|null;cbtAverage:number|null};
  generatedAt:string;
}
interface Activity { id:string; title:string; body:string; created_at:string; status?:string; reference_number?:string }
interface Props { onNavigateTab?: (tab:AdminTabId)=>void; permissions?:string[] }
const apiBase=(import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'');
const notify = (message:string) => window.dispatchEvent(new CustomEvent('upec-admin-toast',{detail:{message,kind:'error'}}));
const money=(value:number|null|undefined)=>value===null||value===undefined?'—':new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0,notation:value>=1000000?'compact':'standard'}).format(value);
const number=(value:number|null|undefined,suffix='')=>value===null||value===undefined?'—':value.toLocaleString('en-NG',{maximumFractionDigits:1})+suffix;

function BarChart({data,formatValue=(v:number)=>number(v),empty='No records in this period'}:{data:Point[];formatValue?:(value:number)=>string;empty?:string}){
 const max=Math.max(1,...data.map(x=>x.value));
 if(!data.some(x=>x.value>0))return <div className="flex h-48 items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-400">{empty}</div>;
 return <div className="rounded-xl bg-slate-50 px-3 pb-3 pt-4">
  <div className="flex h-44 items-end gap-2 sm:gap-4">{data.map((point,index)=><div key={point.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
   <span className="max-w-full truncate text-[9px] font-semibold tabular-nums text-slate-500 sm:text-[10px]">{formatValue(point.value)}</span>
   <div className="flex h-full w-full items-end justify-center"><div title={point.month+': '+formatValue(point.value)} className="w-full max-w-12 rounded-t-md bg-[#111A43] transition-[height] duration-700" style={{height:Math.max(point.value>0?4:0,point.value/max*100)+'%'}}/></div>
   <span className="text-[9px] font-medium text-slate-500 sm:text-[10px]">{point.month}</span>
  </div>)}</div>
 </div>;
}
function LineChart({data,suffix='%',empty='No records in this period'}:{data:Point[];suffix?:string;empty?:string}){
 const points=data.map((p,i)=>({x:24+i*(552/Math.max(1,data.length-1)),y:154-(Math.max(0,Math.min(100,p.value))/100*126),...p}));
 const hasData=data.some(x=>x.value>0);
 if(!hasData)return <div className="flex h-48 items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-400">{empty}</div>;
 const polyline=points.map(p=>p.x+','+p.y).join(' ');
 return <div className="rounded-xl bg-slate-50 px-2 pb-3 pt-4">
  <svg viewBox="0 0 600 190" role="img" aria-label="Six month trend line chart" className="h-44 w-full overflow-visible">
   {[28,91,154].map(y=><line key={y} x1="20" x2="580" y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="4 5"/>)}
   <polyline points={polyline} fill="none" stroke="#C62839" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
   {points.map(p=><g key={p.month}><circle cx={p.x} cy={p.y} r="5" fill="#C62839" stroke="white" strokeWidth="2"><title>{p.month}: {number(p.value,suffix)}</title></circle><text x={p.x} y="180" fontSize="11" fill="#64748b" textAnchor="middle">{p.month}</text></g>)}
  </svg>
 </div>;
}

export default function AdminDashboardPage({onNavigateTab=()=>{},permissions=[]}:Props) {
  const [analytics,setAnalytics]=useState<Analytics|null>(null);
  const [activities,setActivities]=useState<Activity[]>([]);
  const [loading,setLoading]=useState(true);
  const [activityLoading,setActivityLoading]=useState(true);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  const [slide,setSlide]=useState(0);
  const [paused,setPaused]=useState(false);

  useEffect(()=>{
    const token=sessionStorage.getItem('upec_admin_session');
    if(!token){setError('Please sign in again to load dashboard data.');setLoading(false);setActivityLoading(false);return;}
    const controller=new AbortController();
    setLoading(true);setError('');
    fetch(apiBase+'/api/staff/dashboard/analytics',{headers:{Authorization:'Bearer '+token},signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load dashboard analytics.');return data as Analytics;})
      .then(data=>{if(!controller.signal.aborted)setAnalytics(data);})
      .catch(reason=>{if(!controller.signal.aborted){setAnalytics(null);setError(reason instanceof Error?reason.message:'Dashboard data unavailable.');notify(reason instanceof Error?reason.message:'Dashboard data unavailable.');}})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    if(permissions.includes('applications.read')){
      setActivityLoading(true);
      fetch(apiBase+'/api/staff/activity?limit=5',{headers:{Authorization:'Bearer '+token},signal:controller.signal})
        .then(async response=>{const data=await response.json();if(!response.ok)throw Error(data.error||'Recent activity unavailable.');return data;})
        .then(data=>{if(!controller.signal.aborted)setActivities(Array.isArray(data.activities)?data.activities:[]);})
        .catch(()=>{if(!controller.signal.aborted)setActivities([]);})
        .finally(()=>{if(!controller.signal.aborted)setActivityLoading(false);});
    }else{setActivities([]);setActivityLoading(false);}
    return()=>controller.abort();
  },[retry,permissions.join('|')]);

  const slides=useMemo(()=>[
    {title:'Student enrolment',subtitle:'Approved programme applications · six months',kind:'enrolments'},
    {title:'Fee collection',subtitle:'Verified registration and lesson payments · six months',kind:'fees'},
    {title:'Attendance trend',subtitle:'Present and late attendance · six months',kind:'attendance'},
    {title:'CBT performance',subtitle:'Weighted average score from submitted attempts · six months',kind:'cbt'},
    {title:'Operational observations',subtitle:'What the live records currently indicate',kind:'observations'}
  ],[]);
  useEffect(()=>{
    if(paused)return;
    const timer=window.setInterval(()=>setSlide(current=>(current+1)%slides.length),6500);
    return()=>window.clearInterval(timer);
  },[paused,slides.length]);
  const nextSlide=()=>setSlide(current=>(current+1)%slides.length);
  const previousSlide=()=>setSlide(current=>(current+slides.length-1)%slides.length);
  const summary=analytics?.summary;
  const availability=analytics?.availability;
  const observation=useMemo(()=>{
    if(loading)return 'Loading live institutional records…';
    if(error||!analytics)return 'Analytics could not be loaded. Retry to reconnect to the live data service.';
    const notes:string[]=[];
    if(availability?.enrolments)notes.push((summary?.students??0).toLocaleString('en-NG')+' student account(s) are currently registered.');
    if(availability?.feeCollections)notes.push('Recorded fee collections across the six-month chart total '+money(summary?.totalFeesCollected)+'.');
    if(availability?.attendance)notes.push(summary?.attendanceRate===null?'No attendance records are available for the reporting period.':'Attendance is '+number(summary?.attendanceRate, '%')+' across recorded sessions.');
    if(availability?.cbt)notes.push(summary?.cbtAverage===null?'No submitted CBT attempts with scores are available yet.':'The weighted CBT average is '+number(summary?.cbtAverage,'%')+'.');
    const unavailable=Object.entries(availability||{}).filter(([,available])=>!available).map(([key])=>({enrolments:'enrolment',feeCollections:'fee collection',attendance:'attendance',cbt:'CBT'} as Record<string,string>)[key]);
    if(unavailable.length)notes.push('Some data is hidden because the signed-in role lacks access or that data source is unavailable: '+unavailable.join(', ')+'.');
    return notes.join(' ')||'No live records are currently available for the selected reporting period.';
  },[loading,error,analytics,availability,summary]);
  const format=(value:number|null|undefined)=>loading?'—':number(value);
  const active=slides[slide];

  return <div className="flex min-h-0 flex-col gap-4 lg:h-full lg:overflow-auto">
    <header className="flex shrink-0 items-center justify-between gap-3">
      <div className="min-w-0"><h1 className="text-xl font-extrabold leading-tight text-[#111A43] sm:text-2xl">Dashboard</h1><p className="text-[11px] text-slate-500 sm:text-xs">Institutional performance · live database analytics</p></div>
      <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">LIVE DATA</span>
    </header>
    {error&&<div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"><span>{error}</span><button type="button" onClick={()=>setRetry(n=>n+1)} className="shrink-0 font-bold underline">Retry</button></div>}
    <section aria-label="Institution performance statistics" className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-4">
      {[
        {label:'Student accounts',value:format(summary?.students),icon:Users},
        {label:'Fees collected',value:loading?'—':money(summary?.totalFeesCollected),icon:Wallet},
        {label:'Attendance rate',value:format(summary?.attendanceRate===null?null:summary?.attendanceRate)+'%',icon:ClipboardCheck},
        {label:'CBT average',value:format(summary?.cbtAverage===null?null:summary?.cbtAverage)+'%',icon:GraduationCap}
      ].map(({label,value,icon:Icon})=><div key={label} className="flex min-h-[82px] min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
        <div className="min-w-0"><p className="truncate text-lg font-extrabold leading-tight tabular-nums text-[#111A43] sm:text-xl">{value}</p><p className="mt-1 text-[11px] font-medium leading-tight text-slate-600">{label}</p></div><Icon size={19} className="shrink-0 text-[#C62839]"/>
      </div>)}
    </section>

    <section aria-label="Dashboard analytics carousel" onMouseEnter={()=>setPaused(true)} onMouseLeave={()=>setPaused(false)} onFocusCapture={()=>setPaused(true)} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setPaused(false);}} className="relative min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
        <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#C62839]">Performance insights · auto-rotates</p><h2 className="truncate text-sm font-extrabold text-[#111A43]">{active.title}</h2><p className="mt-0.5 text-[10px] text-slate-500">{active.subtitle}</p></div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-[10px] font-semibold tabular-nums text-slate-400">{slide+1} / {slides.length}</span>
          <button type="button" onClick={previousSlide} aria-label="Previous dashboard chart" className="rounded-full border border-slate-200 p-2 text-[#111A43] transition hover:border-[#C62839] hover:text-[#C62839]"><ChevronLeft size={16}/></button>
          <button type="button" onClick={nextSlide} aria-label="Next dashboard chart" className="rounded-full border border-slate-200 p-2 text-[#111A43] transition hover:border-[#C62839] hover:text-[#C62839]"><ChevronRight size={16}/></button>
        </div>
      </div>
      <div key={active.kind} className="min-h-[260px] animate-[dashboardSlideIn_420ms_ease-out] p-4 sm:min-h-[286px] sm:p-5">
        {active.kind==='enrolments'&&<div><div className="mb-3 flex items-end justify-between gap-3"><div><p className="text-3xl font-black tabular-nums text-[#111A43]">{format(analytics?.series.enrolments.reduce((sum,p)=>sum+p.value,0))}</p><p className="text-[11px] text-slate-500">Approved enrolments in the displayed period</p></div><span className="text-[10px] text-slate-400">{availability?.enrolments?'Live records':'Not available'}</span></div>{loading?<div className="h-48 animate-pulse rounded-xl bg-slate-100"/>:availability?.enrolments?<BarChart data={analytics?.series.enrolments||[]}/>:<EmptyChart />}</div>}
        {active.kind==='fees'&&<div><div className="mb-3 flex items-end justify-between gap-3"><div><p className="text-3xl font-black tabular-nums text-[#111A43]">{money(analytics?.series.feeCollections.reduce((sum,p)=>sum+p.value,0)??null)}</p><p className="text-[11px] text-slate-500">Verified payments within the displayed period</p></div><span className="text-[10px] text-slate-400">{availability?.feeCollections?'Live records':'Not available'}</span></div>{loading?<div className="h-48 animate-pulse rounded-xl bg-slate-100"/>:availability?.feeCollections?<BarChart data={analytics?.series.feeCollections||[]} formatValue={money}/>:<EmptyChart />}</div>}
        {active.kind==='attendance'&&<div><div className="mb-3 flex items-end justify-between gap-3"><div><p className="text-3xl font-black tabular-nums text-[#111A43]">{format(summary?.attendanceRate===null?null:summary?.attendanceRate)+'%'}</p><p className="text-[11px] text-slate-500">Present and late / non-excused records</p></div><span className="text-[10px] text-slate-400">{availability?.attendance?'Live records':'Not available'}</span></div>{loading?<div className="h-48 animate-pulse rounded-xl bg-slate-100"/>:availability?.attendance?<LineChart data={analytics?.series.attendance||[]}/>:<EmptyChart />}</div>}
        {active.kind==='cbt'&&<div><div className="mb-3 flex items-end justify-between gap-3"><div><p className="text-3xl font-black tabular-nums text-[#111A43]">{format(summary?.cbtAverage===null?null:summary?.cbtAverage)+'%'}</p><p className="text-[11px] text-slate-500">Weighted score across submitted attempts</p></div><span className="text-[10px] text-slate-400">{availability?.cbt?'Live records':'Not available'}</span></div>{loading?<div className="h-48 animate-pulse rounded-xl bg-slate-100"/>:availability?.cbt?<LineChart data={analytics?.series.cbt||[]}/>:<EmptyChart />}</div>}
        {active.kind==='observations'&&<div className="grid min-h-[220px] grid-cols-1 items-center gap-4 md:grid-cols-[1fr_0.75fr]"><div><p className="text-xs font-bold uppercase tracking-wider text-[#C62839]">Operational observation</p><p className="mt-2 max-w-2xl text-sm leading-7 text-slate-700">{observation}</p><p className="mt-3 text-[10px] text-slate-400">Based on persisted records only. No demo values or estimated trends.</p></div><div className="grid grid-cols-2 gap-2"><div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-semibold text-slate-500">Students</p><p className="mt-1 text-xl font-extrabold text-[#111A43]">{format(summary?.students)}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] font-semibold text-slate-500">Fee collection</p><p className="mt-1 text-xl font-extrabold text-[#111A43]">{money(summary?.totalFeesCollected)}</p></div><div className="col-span-2 rounded-xl border border-slate-100 p-3"><p className="text-[10px] font-semibold text-slate-500">Last analytics refresh</p><p className="mt-1 text-xs font-semibold text-slate-700">{analytics?.generatedAt?new Date(analytics.generatedAt).toLocaleString('en-NG'):'—'}</p></div></div></div>}
      </div>
      <div className="flex items-center justify-center gap-1.5 pb-3">{slides.map((item,index)=><button key={item.kind} type="button" onClick={()=>setSlide(index)} aria-label={'Show '+item.title} className={'h-1.5 rounded-full transition-all '+(slide===index?'w-6 bg-[#C62839]':'w-1.5 bg-slate-300 hover:bg-slate-400')}/>)}</div>
    </section>

    {permissions.includes('applications.read')&&<section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-2"><div><h2 className="text-sm font-bold text-[#111A43]">Recent applications</h2><p className="text-[11px] text-slate-500">Latest application submissions and status updates</p></div><button type="button" onClick={()=>onNavigateTab('students')} className="shrink-0 text-xs font-semibold text-[#C62839]">View all <ArrowUpRight size={12} className="inline"/></button></div>
      {activityLoading?<div className="space-y-2" aria-label="Loading recent applications">{[0,1,2].map(i=><div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100"/>)}</div>:activities.length?<div className="divide-y divide-slate-100">{activities.map(item=><button key={item.id} type="button" onClick={()=>onNavigateTab('students')} className="flex w-full min-w-0 items-center justify-between gap-3 py-2 text-left hover:bg-slate-50"><span className="min-w-0"><span className="block truncate text-xs font-semibold capitalize text-[#111A43]">{item.title}</span><span className="mt-0.5 block truncate text-[11px] text-slate-500">{item.body}</span></span><span className="shrink-0 text-[10px] text-slate-400">{item.created_at?new Date(item.created_at).toLocaleDateString('en-NG',{day:'numeric',month:'short'}):'—'}</span></button>)}</div>:<p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">No application records are available yet.</p>}
    </section>}
    <style>{'@keyframes dashboardSlideIn{from{opacity:.35;transform:translateX(14px)}to{opacity:1;transform:translateX(0)}}'}</style>
  </div>;
}
function EmptyChart(){return <div className="flex h-48 items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-400">No live records available for this chart.</div>}
