import React,{useCallback,useEffect,useState} from 'react';
import {getStudentToken} from '../context/AuthContext';
import {CalendarDays,CheckCircle2,Clock,MapPin,ShieldCheck,LocateFixed,Lock,AlertCircle} from 'lucide-react';

type AttendanceRecord={id:string;attendance_date:string;status:string;created_at:string;check_in_source?:string;location_verified?:boolean;location_accuracy_m?:number;notes?:string};
type AttendanceData={date:string;weekday:number;todayScheduled:boolean;todayRecord:AttendanceRecord|null;attendanceEnabled:boolean;locationConfigured:boolean;locationName:string;locationAddress:string;geofenceRadiusMeters:number;scheduleDays:number[];todaySchedule:Array<{starts_at:string;ends_at:string;room?:string}>;nextAttendanceDate:string|null;metrics:{present:number;late:number;absent:number;excused:number;percentage:number;eligibleDays:number};history:AttendanceRecord[]};
const API=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
const weekdayNames=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const prettyDate=(value?:string|null)=>value?new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeZone:'Africa/Lagos'}).format(new Date(value+'T12:00:00+01:00')):'Not scheduled';
const prettyTime=(value:string)=>value?.slice(0,5)||'';
export default function AttendanceTabView(){
 const [data,setData]=useState<AttendanceData|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[locating,setLocating]=useState(false),[now,setNow]=useState(Date.now());
 const load=useCallback(async()=>{
  const token=getStudentToken();if(!token){setError('Please sign in again to view your attendance.');setLoading(false);return;}
  try{setError('');const r=await fetch(API+'/api/student/attendance',{headers:{Authorization:'Bearer '+token}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Unable to load attendance.');setData(d);}
  catch(e){setError(e instanceof Error?e.message:'Unable to load attendance.');}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{void load();const refresh=()=>void load();const clock=window.setInterval(()=>setNow(Date.now()),30000);window.addEventListener('upec-app-pull-refresh',refresh);return()=>{window.clearInterval(clock);window.removeEventListener('upec-app-pull-refresh',refresh);};},[load]);
 const markAttendance=()=>{
  if(!data?.attendanceEnabled||!data.todayScheduled||data.todayRecord||busy)return;
  if(!navigator.geolocation){setError('Your browser does not support location verification. Please use a supported browser.');return;}
  setBusy(true);setLocating(true);setError('');
  navigator.geolocation.getCurrentPosition(async position=>{
   setLocating(false);
   try{
    const token=getStudentToken();const r=await fetch(API+'/api/student/attendance/check-in',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy})});
    const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Attendance could not be marked.');
    await load();
   }catch(e){setError(e instanceof Error?e.message:'Attendance could not be marked.');}
   finally{setBusy(false);}
  },e=>{setLocating(false);setBusy(false);setError(e.code===1?'Location permission is needed to verify that you are at Pathway. Please allow location access and try again.':e.code===2?'Your current location could not be determined. Move to an open area and try again.':'Location verification timed out. Please try again.');},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
 };
 if(loading)return <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Loading your attendance…</div>;
 if(error&&!data)return <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900"><AlertCircle className="mb-2" size={22}/>{error}<button onClick={()=>{setLoading(true);void load();}} className="ml-3 font-bold underline">Try again</button></div>;
 if(!data)return null;
 const marked=Boolean(data.todayRecord&&['present','late'].includes(data.todayRecord.status));
 const recorded=Boolean(data.todayRecord);
 const isLate=Boolean(data.todayRecord?.status==='late');
 const attendanceTime=data.todayRecord?new Intl.DateTimeFormat('en-NG',{hour:'numeric',minute:'2-digit',timeZone:'Africa/Lagos'}).format(new Date(data.todayRecord.created_at)):'';
 const isTodayStillCheckinDay=data.date===new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
 return <div className="mx-auto w-full max-w-5xl space-y-5">
  <style>{'@keyframes attendancePop{0%{transform:perspective(500px) rotateX(-35deg) scale(.35);opacity:0}65%{transform:perspective(500px) rotateX(8deg) scale(1.12);opacity:1}100%{transform:perspective(500px) rotateX(0) scale(1);opacity:1}}@keyframes attendanceRing{0%{transform:scale(.72);opacity:.8}100%{transform:scale(1.55);opacity:0}}.attendance-pop{animation:attendancePop .7s cubic-bezier(.2,.8,.2,1) both}.attendance-ring{animation:attendanceRing 1.2s ease-out infinite}'}</style>
  <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#111A43] via-[#17285b] to-[#263e79] p-5 text-white shadow-lg sm:p-7">
   <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-[#f0bb5b]">Student attendance</p><h1 className="mt-2 text-2xl font-black sm:text-3xl">Your consistency matters.</h1><p className="mt-2 text-sm text-blue-100">Check in when you arrive for your scheduled physical class at Pathway.</p></div><span className="rounded-2xl border border-white/15 bg-white/10 p-3"><CalendarDays size={26}/></span></div>
   <div className="mt-6 flex flex-wrap items-center gap-2 text-xs text-blue-100"><Clock size={15}/><span>{prettyDate(data.date)}</span><span className="opacity-50">•</span><span>{weekdayNames[data.weekday===7?0:data.weekday]}</span></div>
  </section>
  <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
   {[{label:'Present',value:data.metrics.present,tone:'text-emerald-700'},{label:'Late',value:data.metrics.late,tone:'text-amber-700'},{label:'Absent',value:data.metrics.absent,tone:'text-rose-700'},{label:'Attendance rate',value:data.metrics.percentage+'%',tone:'text-[#111A43]'}].map(item=><article key={item.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-semibold text-slate-500">{item.label}</p><p className={'mt-2 text-2xl font-black '+item.tone}>{item.value}</p><p className="mt-1 text-[10px] text-slate-400">{item.label==='Attendance rate'?data.metrics.eligibleDays+' scheduled days counted':'Your attendance record'}</p></article>)}
  </section>
  <section className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(280px,.85fr)]">
   <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
    <div className="flex items-center gap-2"><MapPin className="text-[#C62839]" size={19}/><h2 className="font-extrabold text-[#111A43]">Today’s check-in</h2></div>
    <p className="mt-1 text-xs text-slate-500">School attendance is available only on scheduled physical class days.</p>
    {marked?<div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center"><div className="relative mx-auto flex h-24 w-24 items-center justify-center"><div className="attendance-ring absolute inset-0 rounded-full border-2 border-emerald-300"/><div className="attendance-pop flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-700 text-white shadow-[0_12px_25px_rgba(5,150,105,.35)]"><CheckCircle2 size={46} strokeWidth={2.5}/></div></div><h3 className="mt-4 text-xl font-black text-emerald-900">{isLate?'You’re checked in!':'You’re present!'}</h3><p className="mt-2 text-sm leading-6 text-emerald-800">{isLate?'You made it to class. Keep showing up and building your consistency!':'Great job showing up today. Keep building your consistency!'}</p><p className="mt-3 text-xs font-semibold text-emerald-700">Checked in at {attendanceTime}</p></div>
    :recorded?<div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-5"><p className="font-bold capitalize text-[#111A43]">Today’s attendance: {data.todayRecord!.status}</p><p className="mt-1 text-sm text-slate-600">Your attendance for today has already been recorded by the school. Contact the school office if you believe it needs correction.</p></div>
    :!data.todayScheduled?<div className="mt-5 rounded-2xl bg-slate-50 p-5"><p className="font-bold text-[#111A43]">No class scheduled today</p><p className="mt-1 text-sm text-slate-500">Enjoy your day. An unscheduled day will not count as an absence.</p></div>
    :!isTodayStillCheckinDay?<div className="mt-5 rounded-2xl bg-slate-50 p-5"><p className="font-bold text-[#111A43]">Today’s attendance is closed</p><p className="mt-1 text-sm text-slate-500">Check-in is available only on the scheduled attendance day.</p></div>
    :!data.attendanceEnabled?<div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-5"><div className="flex items-center gap-2 text-amber-900"><Lock size={18}/><strong className="text-sm">Location verification is being configured</strong></div><p className="mt-2 text-sm leading-6 text-amber-800">You can view your attendance here. Check-in will become available once the exact Pathway school pin has been configured.</p></div>
    :<div className="mt-5 rounded-2xl bg-slate-50 p-5"><p className="font-bold text-[#111A43]">Ready to check in?</p><p className="mt-1 text-sm leading-6 text-slate-600">Allow precise location access when prompted. Your location is checked securely against the school boundary.</p><button disabled={busy} onClick={markAttendance} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#C62839] px-5 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#a51b2b] disabled:opacity-60">{locating?<><LocateFixed className="animate-pulse" size={18}/>Checking your location…</>:<><ShieldCheck size={18}/>Mark today’s attendance</>}</button></div>}
    {error&&<p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    <div className="mt-5 flex items-start gap-3 rounded-xl border border-slate-100 p-3"><MapPin className="mt-0.5 shrink-0 text-slate-400" size={17}/><div><p className="text-xs font-bold text-[#111A43]">{data.locationName}</p><p className="mt-1 text-xs leading-5 text-slate-500">{data.locationAddress}</p><p className="mt-1 text-[10px] text-slate-400">GPS verification required · One check-in per day</p></div></div>
   </div>
   <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><h2 className="font-extrabold text-[#111A43]">Your next class day</h2><p className="mt-2 text-2xl font-black text-[#C62839]">{prettyDate(data.nextAttendanceDate)}</p><p className="mt-1 text-xs text-slate-500">Based on your configured physical timetable.</p><div className="mt-5 border-t border-slate-100 pt-4"><h3 className="text-xs font-bold text-[#111A43]">Today’s timetable</h3>{data.todaySchedule.length?data.todaySchedule.map((item,i)=><div key={i} className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"><span className="text-xs font-semibold text-slate-600">{prettyTime(item.starts_at)} – {prettyTime(item.ends_at)}</span><span className="text-[10px] text-slate-400">{item.room||'Scheduled class'}</span></div>):<p className="mt-3 text-xs text-slate-500">No physical session scheduled today.</p>}</div></div>
  </section>
  <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><div><h2 className="font-extrabold text-[#111A43]">Attendance history</h2><p className="mt-1 text-xs text-slate-500">Your recorded check-ins and staff attendance entries</p></div><div className="mt-4 divide-y divide-slate-100">{data.history.length?data.history.map(row=><div key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="text-sm font-bold text-[#111A43]">{prettyDate(row.attendance_date)}</p><p className="mt-1 text-[11px] text-slate-500">{row.check_in_source==='student'?'Student location check-in':'Recorded by school staff'}{row.location_verified?' · Location verified':''}</p></div><span className={'rounded-full px-3 py-1 text-[10px] font-bold capitalize '+(row.status==='present'?'bg-emerald-50 text-emerald-700':row.status==='late'?'bg-amber-50 text-amber-700':row.status==='absent'?'bg-rose-50 text-rose-700':'bg-blue-50 text-blue-700')}>{row.status}</span></div>):<p className="py-8 text-center text-sm text-slate-400">No attendance records yet. Your attendance history will appear here.</p>}</div></section>
 </div>;
}
