import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, FileText, ClipboardCheck, AlertCircle, GraduationCap, CreditCard, BookOpen, Users, Bell, ChevronLeft, ChevronRight, Wallet, TrendingUp, RefreshCw } from 'lucide-react';
import { AdminTabId } from '../types';

interface Metrics { total:number; students:number; submitted:number; under_review:number; action_required:number; approved?:number; rejected?:number }
interface Point { month:string; value:number; attempts?:number }
interface Analytics {
  months:{key:string;label:string}[];
  series:{enrolments:Point[];feeCollections:Point[];attendance:Point[];cbt:Point[]};
  availability:{enrolments:boolean;feeCollections:boolean;attendance:boolean;cbt:boolean};
  summary:{students:number|null;totalFeesCollected:number|null;attendanceRate:number|null;cbtAverage:number|null};
  generatedAt:string;
}
interface Activity {id:string;title:string;body:string;created_at:string}
interface Props { onNavigateTab?: (tab:AdminTabId)=>void }
const API_BASE=(import.meta.env.VITE_API_URL||'http://localhost:5000').replace(/\/$/,'');
const notify=(message:string)=>window.dispatchEvent(new CustomEvent('upec-admin-toast',{detail:{message,kind:'error'}}));
const money=(value:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:0}).format(value);
const number=(value:number)=>new Intl.NumberFormat('en-NG').format(value);

function DataSlide({title,subtitle,points,available,format=(value:number)=>number(value),accent='#C62839',empty='No records are available for this period.'}:{title:string;subtitle:string;points:Point[];available:boolean;format?:(value:number)=>string;accent?:string;empty?:string}) {
  const max=Math.max(1,...points.map(point=>point.value));
  return <div className="flex h-full min-h-[260px] flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-sm font-bold text-[#111A43]">{title}</h3><p className="mt-1 text-[11px] text-slate-500">{subtitle}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${available?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700'}`}>{available?'Live database data':'Data unavailable'}</span></div>
    {!available?<div className="flex flex-1 items-center justify-center text-center text-xs text-slate-500">This dataset could not be loaded for your staff permissions or is temporarily unavailable.</div>:!points.length||points.every(point=>!point.value)?<div className="flex flex-1 items-center justify-center text-center text-xs text-slate-500">{empty}</div>:<div className="mt-5 flex flex-1 items-end gap-2 sm:gap-3">
      {points.map(point=><div key={point.month} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-2">
        <div className="text-center text-[10px] font-semibold text-[#111A43]">{format(point.value)}</div>
        <div className="flex h-28 items-end rounded-t-lg bg-slate-50 px-1"><div title={`${point.month}: ${format(point.value)}`} className="w-full rounded-t-md transition-all duration-500" style={{height:`${Math.max(point.value>0?5:0,point.value/max*100)}%`,background:accent}}/></div>
        <div className="truncate text-center text-[10px] text-slate-500">{point.month}</div>
      </div>)}
    </div>}
  </div>;
}

export default function AdminDashboardPage({onNavigateTab=()=>{}}:Props) {
  const [metrics,setMetrics]=useState<Metrics|null>(null);
  const [analytics,setAnalytics]=useState<Analytics|null>(null);
  const [activities,setActivities]=useState<Activity[]>([]);
  const [loading,setLoading]=useState(true);
  const [analyticsLoading,setAnalyticsLoading]=useState(true);
  const [activityLoading,setActivityLoading]=useState(true);
  const [retry,setRetry]=useState(0);
  const [activeGraph,setActiveGraph]=useState(0);
  const [sliderPaused,setSliderPaused]=useState(false);
  useEffect(()=>{const refresh=()=>setRetry(value=>value+1);window.addEventListener('upec-admin-refresh-active-module',refresh);return()=>window.removeEventListener('upec-admin-refresh-active-module',refresh);},[]);
  useEffect(()=>{if(sliderPaused)return;const timer=window.setInterval(()=>setActiveGraph(index=>(index+1)%7),3500);return()=>window.clearInterval(timer);},[sliderPaused]);
  useEffect(()=>{const timer=window.setInterval(()=>setRetry(value=>value+1),60_000);return()=>window.clearInterval(timer);},[]);

  useEffect(()=>{
    const controller=new AbortController();
    const token=sessionStorage.getItem('upec_admin_session');
    if(!token){setLoading(false);setAnalyticsLoading(false);setActivityLoading(false);return()=>controller.abort();}
    const headers={Authorization:'Bearer '+token};
    setLoading(true);setAnalyticsLoading(true);setActivityLoading(true);
    const request=async(path:string)=>{const response=await fetch(API_BASE+'/api/staff'+path,{headers,signal:controller.signal});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||`Unable to load ${path}`);return data;};
    request('/applications/metrics').then(data=>{if(!controller.signal.aborted)setMetrics(data);}).catch(error=>{if(!controller.signal.aborted){setMetrics(null);notify(error instanceof Error?error.message:'Application metrics unavailable.');}}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    request('/dashboard/analytics').then(data=>{if(!controller.signal.aborted)setAnalytics(data);}).catch(error=>{if(!controller.signal.aborted){setAnalytics(null);notify(error instanceof Error?error.message:'Dashboard analytics unavailable.');}}).finally(()=>{if(!controller.signal.aborted)setAnalyticsLoading(false);});
    request('/activity').then(data=>{if(!controller.signal.aborted){const rows=Array.isArray(data.activities)?data.activities:[];setActivities(rows.map((item:Record<string,unknown>)=>({id:String(item.id||''),title:String(item.title||'Activity'),body:String(item.message||item.body||''),created_at:String(item.created_at||item.sent_at||'')})).sort((a:Activity,b:Activity)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,5));}}).catch(()=>{if(!controller.signal.aborted)setActivities([]);}).finally(()=>{if(!controller.signal.aborted)setActivityLoading(false);});
    return()=>controller.abort();
  },[retry]);

  const cards=[
    {label:'Registered students',value:metrics?.students,icon:GraduationCap,tab:'students' as AdminTabId},
    {label:'Applications',value:metrics?.total,icon:FileText,tab:'students' as AdminTabId},
    {label:'Submitted',value:metrics?.submitted,icon:ClipboardCheck,tab:'students' as AdminTabId},
    {label:'Under review',value:metrics?.under_review,icon:Users,tab:'students' as AdminTabId},
    {label:'Action required',value:metrics?.action_required,icon:AlertCircle,tab:'students' as AdminTabId},
  ];
  const actions=[
    {label:'Review applications',tab:'students' as AdminTabId,icon:ClipboardCheck},
    {label:'Review payments',tab:'finance' as AdminTabId,icon:CreditCard},
    {label:'Manage assessments',tab:'cbt' as AdminTabId,icon:BookOpen},
    {label:'Manage notices',tab:'notices' as AdminTabId,icon:Bell},
  ];
  const breakdown=[
    {label:'Submitted',value:metrics?.submitted||0,color:'#111A43'},
    {label:'Under review',value:metrics?.under_review||0,color:'#D5A75B'},
    {label:'Action required',value:metrics?.action_required||0,color:'#C62839'},
    {label:'Approved',value:metrics?.approved||0,color:'#15803D'},
    {label:'Rejected',value:metrics?.rejected||0,color:'#64748B'},
  ];
  const maxCount=Math.max(1,...breakdown.map(item=>item.value));
  const slides=useMemo(()=>[
    {title:'Application overview',content:<div className="flex h-full min-h-[260px] flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"><div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-[#111A43]">Application overview</h3><p className="mt-1 text-[11px] text-slate-500">Live totals from registered application records</p></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">Live database data</span></div><div className="flex flex-1 flex-wrap items-center justify-center gap-7 py-5"><div className="flex h-36 w-36 shrink-0 items-center justify-center rounded-full" style={{background:metrics&&metrics.total>0?`conic-gradient(#C62839 0% ${Math.min(100,metrics.action_required/metrics.total*100)}%,#111A43 ${Math.min(100,metrics.action_required/metrics.total*100)}% 100%)`:'#e2e8f0'}}><div className="flex h-28 w-28 flex-col items-center justify-center rounded-full bg-white"><strong className="text-2xl text-[#111A43]">{loading?'—':number(metrics?.total||0)}</strong><span className="text-xs text-slate-500">Applications</span></div></div><div className="grid grid-cols-2 gap-3 text-xs">{[{label:'Students',value:metrics?.students},{label:'Submitted',value:metrics?.submitted},{label:'Under review',value:metrics?.under_review},{label:'Action required',value:metrics?.action_required}].map(item=><div key={item.label} className="rounded-xl bg-[#F7F8FC] p-3"><p className="text-lg font-extrabold text-[#111A43]">{loading?'—':number(item.value||0)}</p><p className="text-slate-500">{item.label}</p></div>)}</div></div></div>},
    {title:'Application review distribution',content:<div className="flex h-full min-h-[260px] flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"><div><h3 className="text-sm font-bold text-[#111A43]">Application review distribution</h3><p className="mt-1 text-[11px] text-slate-500">Persisted application statuses across the institution</p></div><div className="mt-5 flex-1 space-y-3">{breakdown.map(item=><div key={item.label}><div className="mb-1 flex justify-between text-xs"><span className="text-slate-600">{item.label}</span><strong className="text-[#111A43]">{loading?'—':number(item.value)}</strong></div><div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full transition-all duration-500" style={{width:metrics?`${Math.min(100,item.value/maxCount*100)}%`:'0%',background:item.color}}/></div></div>)}</div></div>},
    {title:'Student enrolment trend',content:<DataSlide title="Student enrolment trend" subtitle="Approved applications grouped by original application month · last six months" points={analytics?.series.enrolments||[]} available={!analyticsLoading&&!!analytics?.availability.enrolments} empty="No approved enrolments were recorded in this period."/>},
    {title:'Revenue breakdown',content:<DataSlide title="Revenue breakdown" subtitle="Recorded monthly and registration fee payments · last six months" points={analytics?.series.feeCollections||[]} available={!analyticsLoading&&!!analytics?.availability.feeCollections} format={money} accent="#D5A75B" empty="No recorded fee collections were found in this period."/>},
    {title:'Attendance trend',content:<DataSlide title="Attendance trend" subtitle="Present and late attendance rate · last six months" points={analytics?.series.attendance||[]} available={!analyticsLoading&&!!analytics?.availability.attendance} format={(value)=>`${value.toFixed(1)}%`} accent="#15803D" empty="No attendance records were recorded in this period."/>},
    {title:'CBT performance',content:<DataSlide title="CBT performance" subtitle="Weighted score across submitted assessment attempts · last six months" points={analytics?.series.cbt||[]} available={!analyticsLoading&&!!analytics?.availability.cbt} format={(value)=>`${value.toFixed(1)}%`} accent="#111A43" empty="No submitted CBT attempts were recorded in this period."/>},
    {title:'Operational indicators',content:<div className="flex h-full min-h-[260px] flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"><div><h3 className="text-sm font-bold text-[#111A43]">Live operational indicators</h3><p className="mt-1 text-[11px] text-slate-500">Current database-derived academic and assessment performance</p></div><div className="mt-5 grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">{[{label:'Fees collected',value:analytics?.summary.totalFeesCollected==null?'—':money(analytics.summary.totalFeesCollected),note:'Recorded payments'},{label:'Attendance rate',value:analytics?.summary.attendanceRate==null?'—':`${analytics.summary.attendanceRate}%`,note:'Present + late, excluding excused'},{label:'CBT average',value:analytics?.summary.cbtAverage==null?'—':`${analytics.summary.cbtAverage}%`,note:'Submitted assessment attempts'}].map(item=><div key={item.label} className="flex flex-col justify-center rounded-xl bg-[#F7F8FC] p-4"><p className="text-xl font-extrabold text-[#111A43]">{analyticsLoading?'…':item.value}</p><p className="mt-1 text-xs font-semibold text-slate-700">{item.label}</p><p className="mt-1 text-[10px] text-slate-500">{item.note}</p></div>)}</div></div>}
  ],[metrics,loading,breakdown,maxCount,analytics,analyticsLoading]);
  const active=slides[activeGraph];

  return <div className="flex min-h-0 flex-col gap-4 lg:h-full lg:overflow-auto">
    <header className="flex shrink-0 items-center justify-between gap-3"><div className="min-w-0"><h1 className="text-xl font-extrabold leading-tight text-[#111A43] sm:text-2xl">Dashboard</h1><p className="truncate text-[10px] leading-tight text-slate-500 sm:text-xs">Institution operations overview · live records</p></div><button type="button" onClick={()=>setRetry(value=>value+1)} disabled={loading||analyticsLoading} className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#111A43] hover:border-[#C62839] disabled:opacity-50"><RefreshCw size={14} className={loading||analyticsLoading?'animate-spin':''}/>Refresh data</button></header>
    <section aria-label="Live application metrics" className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">{cards.map(({label,value,icon:Icon,tab})=><button type="button" key={label} onClick={()=>onNavigateTab(tab)} className="flex min-h-[68px] min-w-0 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left transition hover:border-[#C62839] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C62839]"><div className="min-w-0"><p className="text-lg font-extrabold leading-tight text-[#111A43]">{loading?<span className="block h-5 w-14 animate-pulse rounded bg-slate-200" aria-label="Loading metric"/>:typeof value==='number'?number(value):'—'}</p><p className="truncate text-[11px] font-medium text-slate-600" title={label}>{label}</p></div><Icon size={19} className="shrink-0 text-[#C62839]"/></button>)}</section>
    <section aria-label="Quick actions" className="shrink-0"><h2 className="mb-2 text-sm font-bold text-[#111A43]">Quick actions</h2><div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{actions.map(({label,tab,icon:Icon})=><button key={label} type="button" onClick={()=>onNavigateTab(tab)} className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-3 text-left text-xs font-semibold text-[#111A43] hover:border-[#C62839]"><Icon size={17} className="shrink-0 text-[#C62839]"/><span className="min-w-0 flex-1">{label}</span><ArrowUpRight size={14} className="shrink-0 text-slate-400"/></button>)}</div></section>
    <section aria-label="Institution analytics charts" className="min-w-0"><div className="mb-2 flex items-center justify-between"><div><h2 className="text-sm font-bold text-[#111A43]">Analytics overview</h2><p className="text-[10px] text-slate-500">{analytics?.generatedAt?`Updated ${new Date(analytics.generatedAt).toLocaleTimeString()}`:'Waiting for live analytics'}</p></div><div className="flex items-center gap-2"><span className="text-[10px] tabular-nums text-slate-500">{activeGraph+1} / {slides.length}</span><button type="button" aria-label="Previous chart" onClick={()=>setActiveGraph(n=>(n+slides.length-1)%slides.length)} className="rounded-lg border border-slate-200 bg-white p-2 hover:bg-slate-50"><ChevronLeft size={18}/></button><button type="button" aria-label="Next chart" onClick={()=>setActiveGraph(n=>(n+1)%slides.length)} className="rounded-lg border border-slate-200 bg-white p-2 hover:bg-slate-50"><ChevronRight size={18}/></button></div></div><div className="overflow-hidden rounded-2xl" onMouseEnter={()=>setSliderPaused(true)} onMouseLeave={()=>setSliderPaused(false)} onFocusCapture={()=>setSliderPaused(true)} onBlurCapture={()=>setSliderPaused(false)}><div className="flex transition-transform duration-700 ease-in-out" style={{transform:`translateX(-${activeGraph*100}%)`}}>{slides.map(slide=><div key={slide.title} className="w-full shrink-0 px-0.5">{slide.content}</div>)}</div></div><div className="mt-2 flex justify-center gap-1.5" aria-label="Slide position">{slides.map((slide,index)=><button key={slide.title} type="button" aria-label={`Show ${slide.title}`} aria-current={index===activeGraph?'true':undefined} onClick={()=>setActiveGraph(index)} className={`h-1.5 rounded-full transition-all ${index===activeGraph?'w-6 bg-[#C62839]':'w-1.5 bg-slate-300 hover:bg-slate-400'}`}/>)}</div></section>
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4"><div className="mb-3 flex items-center justify-between"><div><h2 className="text-sm font-bold text-[#111A43]">Recent application activity</h2><p className="text-xs text-slate-500">Latest application records returned by the staff API</p></div><button type="button" onClick={()=>onNavigateTab('students')} className="text-xs font-semibold text-[#C62839]">View applications</button></div>{activities.length?<div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">{activities.map((item,index)=><button type="button" key={item.id||index} onClick={()=>onNavigateTab('students')} className="min-w-0 rounded-xl border border-slate-200 bg-[#F7F8FC] p-3 text-left hover:border-[#C62839]"><p className="truncate text-xs font-bold text-[#111A43]">{item.title}</p><p className="mt-1 line-clamp-2 text-xs text-slate-500">{item.body}</p><p className="mt-2 text-[10px] text-slate-400">{item.created_at&&!Number.isNaN(Date.parse(item.created_at))?new Date(item.created_at).toLocaleString():''}</p></button>)}</div>:<p className="rounded-lg bg-slate-50 p-4 text-xs text-slate-500">{activityLoading?'Loading recent activity…':'No activity records are currently available.'}</p>}</section>
    {!loading&&!metrics&&<p className="text-xs text-amber-700">Live application totals are unavailable. Check staff access and the API response; the dashboard does not substitute sample figures.</p>}
  </div>;
}
