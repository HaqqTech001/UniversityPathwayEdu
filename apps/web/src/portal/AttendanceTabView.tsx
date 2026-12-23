import React,{useCallback,useEffect,useState} from 'react';
import {getStudentToken} from '../context/AuthContext';
import {ArrowLeft,CalendarDays,CheckCircle2,Clock3,MapPin,LocateFixed,AlertCircle,BarChart3,Footprints} from 'lucide-react';

type AttendanceRecord={id:string;attendance_date:string;status:string;created_at:string;check_in_source?:string;location_verified?:boolean;location_accuracy_m?:number;notes?:string};
type AttendanceBucket={label:string;present:number;absent:number};
type AttendanceData={date:string;weekday:number;todayScheduled:boolean;todayRecord:AttendanceRecord|null;attendanceEnabled:boolean;locationConfigured:boolean;locationName:string;locationAddress:string;geofenceRadiusMeters:number;maxLocationAccuracyMeters:number;nextAttendanceDate:string|null;punctualityCutoff:string;metrics:{present:number;late:number;absent:number;percentage:number;eligibleDays:number};analytics:{week:AttendanceBucket[];month:AttendanceBucket[];year:AttendanceBucket[]};history:AttendanceRecord[]};
const API=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
const prettyDate=(value?:string|null)=>value?new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeZone:'Africa/Lagos'}).format(new Date(value+'T12:00:00+01:00')):'Not available';
const prettyTime=(value:string)=>value?new Intl.DateTimeFormat('en-NG',{hour:'numeric',minute:'2-digit',timeZone:'Africa/Lagos'}).format(new Date(value)):'';
const returnMessage=(weekday:number)=>weekday===6?'Saturday check-in is optional. Enjoy your weekend and return on Monday.':weekday===7?'Sunday is a rest day. Attendance opens again on Monday.':'Great work showing up today. Come back tomorrow to take attendance again.';
function AttendanceChart({title,subtitle,data}:{title:string;subtitle:string;data:AttendanceBucket[]}){
 const max=Math.max(1,...data.map(item=>Math.max(item.present,item.absent)));
 return <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
  <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-extrabold text-[#111A43]">{title}</h2><p className="mt-1 text-xs text-slate-500">{subtitle}</p></div><div className="flex flex-wrap gap-3 text-[10px] font-bold"><span className="inline-flex items-center gap-1.5 text-emerald-700"><i className="h-2.5 w-2.5 rounded-full bg-emerald-500"/>Present</span><span className="inline-flex items-center gap-1.5 text-rose-700"><i className="h-2.5 w-2.5 rounded-full bg-rose-500"/>Absent</span></div></div>
  <div className="mt-5 space-y-3" role="img" aria-label={title+' chart comparing present and absent attendance counts'}>
   {data.length?data.map((item,index)=><div key={item.label+'-'+index} className="grid grid-cols-[34px_minmax(0,1fr)] items-center gap-3">
    <span className="text-[10px] font-bold text-slate-500">{item.label}</span>
    <div className="grid grid-cols-2 gap-3">
     <div className="min-w-0"><div className="h-2.5 overflow-hidden rounded-full bg-emerald-50"><div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600 transition-all duration-700" style={{width:(item.present/max*100)+'%'}}/></div><p className="mt-1 text-[10px] font-semibold text-emerald-700">{item.present} present</p></div>
     <div className="min-w-0"><div className="h-2.5 overflow-hidden rounded-full bg-rose-50"><div className="h-full rounded-full bg-gradient-to-r from-rose-400 to-rose-600 transition-all duration-700" style={{width:(item.absent/max*100)+'%'}}/></div><p className="mt-1 text-[10px] font-semibold text-rose-700">{item.absent} absent</p></div>
    </div>
   </div>):<p className="py-6 text-center text-sm text-slate-400">No attendance data available yet.</p>}
  </div>
 </section>;
}
export default function AttendanceTabView(){
 const [data,setData]=useState<AttendanceData|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[locating,setLocating]=useState(false),[now,setNow]=useState(Date.now()),[showDetails,setShowDetails]=useState(false);
 const load=useCallback(async()=>{
  const token=getStudentToken();if(!token){setError('Please sign in again to view your attendance.');setLoading(false);return;}
  try{setError('');const response=await fetch(API+'/api/student/attendance',{headers:{Authorization:'Bearer '+token}});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||'Unable to load attendance.');setData(result);}
  catch(e){setError(e instanceof Error?e.message:'Unable to load attendance.');}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{void load();const refresh=()=>void load();const clock=window.setInterval(()=>setNow(Date.now()),15000);const dailyRefresh=window.setInterval(refresh,30000);window.addEventListener('upec-app-pull-refresh',refresh);window.addEventListener('focus',refresh);return()=>{window.clearInterval(clock);window.clearInterval(dailyRefresh);window.removeEventListener('upec-app-pull-refresh',refresh);window.removeEventListener('focus',refresh);};},[load]);
 const markAttendance=()=>{
  if(!data?.attendanceEnabled||!data.todayScheduled||data.todayRecord||busy||data.weekday===7)return;
  if(!navigator.geolocation){setError('Your browser does not support location verification. Please use a supported browser.');return;}
  const requiredAccuracy=data.maxLocationAccuracyMeters||50;
  setBusy(true);setLocating(true);setError('');
  let watchId:number|null=null,timeoutId:number|null=null,finished=false,bestAccuracy=Infinity;
  const stopWatching=()=>{if(watchId!==null)navigator.geolocation.clearWatch(watchId);if(timeoutId!==null)window.clearTimeout(timeoutId);};
  const fail=(message:string)=>{if(finished)return;finished=true;stopWatching();setLocating(false);setBusy(false);setError(message);};
  const submit=async(position:GeolocationPosition)=>{
   if(finished)return;finished=true;stopWatching();setLocating(false);
   try{
    const token=getStudentToken();if(!token)throw new Error('Please sign in again before checking in.');
    const response=await fetch(API+'/api/student/attendance/check-in',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy})});
    const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||'Attendance could not be marked.');
    await load();
   }catch(e){setError(e instanceof Error?e.message:'Attendance could not be marked.');}
   finally{setBusy(false);}
  };
  try{
   watchId=navigator.geolocation.watchPosition(position=>{
    const accuracy=position.coords.accuracy;
    if(Number.isFinite(accuracy)&&accuracy>0)bestAccuracy=Math.min(bestAccuracy,accuracy);
    if(Number.isFinite(accuracy)&&accuracy>0&&accuracy<=requiredAccuracy)void submit(position);
   },e=>{
    fail(e.code===1?'Location permission is needed to verify that you are at Pathway. Allow location access for this site and try again.':e.code===2?'Your device could not determine its location. Turn on device location services, move to an open area and try again.':'GPS location timed out. Please try again with your device location services enabled.');
   },{enableHighAccuracy:true,timeout:30000,maximumAge:0});
   timeoutId=window.setTimeout(()=>{
    if(bestAccuracy<Infinity)fail('Your best GPS reading was '+Math.round(bestAccuracy)+' metres accuracy. Attendance requires '+requiredAccuracy+' metres or better. Use a phone with precise location/GPS enabled, move outdoors briefly, then retry. The school boundary has not been relaxed.');
    else fail('Your device did not return a GPS reading. Turn on device location services and allow precise location for this site, then retry.');
   },30000);
  }catch(e){fail(e instanceof Error?e.message:'Unable to start GPS location. Please check your browser permissions.');}
 };
 if(loading)return <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Loading your attendance…</div>;
 if(error&&!data)return <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900"><AlertCircle className="mb-2" size={22}/>{error}<button onClick={()=>{setLoading(true);void load();}} className="ml-3 font-bold underline">Try again</button></div>;
 if(!data)return null;
 const todayKey=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
 const isCurrentDay=data.date===todayKey,isSunday=data.weekday===7,recorded=Boolean(data.todayRecord),isPresent=Boolean(data.todayRecord&&['present','late'].includes(data.todayRecord.status)),isLate=data.todayRecord?.status==='late';
 const checkInTime=data.todayRecord?prettyTime(data.todayRecord.created_at):'';
 if(showDetails)return <div className="mx-auto w-full max-w-5xl space-y-5 attendance-enter">
  <button type="button" onClick={()=>setShowDetails(false)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-[#111A43] shadow-sm transition hover:-translate-x-0.5"><ArrowLeft size={17}/>Back to attendance</button>
  <header className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#111A43] via-[#17285b] to-[#263e79] p-6 text-white shadow-lg"><div className="flex items-center gap-3"><span className="rounded-2xl bg-white/10 p-3"><BarChart3 size={25}/></span><div><p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#f0bb5b]">Attendance insights</p><h1 className="mt-1 text-2xl font-black">Full attendance details</h1></div></div><p className="mt-3 text-sm leading-6 text-blue-100">Understand your attendance across the week, month and year. Saturday check-ins count as present; missed Saturdays and Sundays are never counted as absent.</p></header>
  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4"><p className="text-xs font-semibold text-emerald-800">Present days</p><p className="mt-1 text-2xl font-black text-emerald-800">{data.metrics.present}</p></div><div className="rounded-2xl border border-rose-100 bg-rose-50 p-4"><p className="text-xs font-semibold text-rose-800">Absent days</p><p className="mt-1 text-2xl font-black text-rose-800">{data.metrics.absent}</p></div><div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-4 sm:col-span-1"><p className="text-xs font-semibold text-slate-500">Punctuality</p><p className="mt-1 text-2xl font-black text-[#111A43]">{Math.max(0,data.metrics.present-data.metrics.late)}</p><p className="mt-1 text-[10px] text-slate-500">On-time check-ins</p></div></div>
  <AttendanceChart title="Days present vs absent this week" subtitle="Each weekday is labelled. Saturday is shown but never creates an absence." data={data.analytics.week}/>
  <AttendanceChart title="Days present vs absent this month" subtitle="Daily attendance for the current month. Sundays are excluded." data={data.analytics.month}/>
  <AttendanceChart title="Days present vs absent this year" subtitle="Monthly totals for the current year." data={data.analytics.year}/>
  <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-extrabold text-[#111A43]">Recent attendance records</h2><div className="mt-3 divide-y divide-slate-100">{data.history.length?data.history.slice(0,30).map(row=><div key={row.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm font-bold text-[#111A43]">{prettyDate(row.attendance_date)}</p><p className="mt-1 text-[10px] text-slate-500">{row.check_in_source==='student'?'Location-verified check-in':'School attendance record'}{row.location_verified?' · Location verified':''}{row.status==='present'||row.status==='late'?' · '+prettyTime(row.created_at):''}</p></div><span className={'rounded-full px-3 py-1 text-[10px] font-bold capitalize '+(row.status==='present'?'bg-emerald-50 text-emerald-700':row.status==='late'?'bg-amber-50 text-amber-700':row.status==='absent'?'bg-rose-50 text-rose-700':'bg-blue-50 text-blue-700')}>{row.status}</span></div>):<p className="py-6 text-center text-sm text-slate-400">No attendance records yet.</p>}</div></section>
 </div>;
 return <div className="mx-auto w-full max-w-5xl space-y-5">
  <style>{'@keyframes attendanceEnter{0%{transform:perspective(900px) rotateX(-24deg) translateY(20px) scale(.96);opacity:0}65%{transform:perspective(900px) rotateX(5deg) translateY(-2px);opacity:1}100%{transform:perspective(900px) rotateX(0) translateY(0);opacity:1}}@keyframes attendancePulse{0%{transform:scale(.82);opacity:.75}100%{transform:scale(1.5);opacity:0}}.attendance-enter{animation:attendanceEnter .65s cubic-bezier(.2,.8,.2,1) both}.attendance-pulse{animation:attendancePulse 1.3s ease-out infinite}'}</style>
  <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#111A43] via-[#17285b] to-[#263e79] p-5 text-white shadow-lg sm:p-7 attendance-enter">
   <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-[#f0bb5b]">Daily attendance</p><h1 className="mt-2 text-2xl font-black sm:text-3xl">Show up. Stay consistent.</h1><p className="mt-2 max-w-xl text-sm leading-6 text-blue-100">One quick, location-verified check-in each attendance day. No class-by-class attendance screens.</p></div><span className="rounded-2xl border border-white/15 bg-white/10 p-3"><CalendarDays size={26}/></span></div>
   <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-blue-100"><Clock3 size={15}/><span>{prettyDate(data.date)}</span><span className="opacity-50">•</span><span>{isSunday?'Sunday · Rest day':'Daily check-in'}</span></div>
  </section>
  <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
   <article className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm"><p className="text-xs font-semibold text-slate-500">Present days</p><p className="mt-2 text-3xl font-black text-emerald-700">{data.metrics.present}</p><p className="mt-1 text-[10px] text-slate-400">Verified attendance</p></article>
   <article className="rounded-2xl border border-rose-100 bg-white p-4 shadow-sm"><p className="text-xs font-semibold text-slate-500">Absent days</p><p className="mt-2 text-3xl font-black text-rose-700">{data.metrics.absent}</p><p className="mt-1 text-[10px] text-slate-400">Weekdays missed</p></article>
   <button type="button" onClick={()=>setShowDetails(true)} className="col-span-2 flex min-h-[112px] items-center justify-between gap-3 rounded-2xl border border-[#dce4ef] bg-white p-4 text-left shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg sm:col-span-1"><span><span className="block text-xs font-bold text-[#111A43]">View full attendance details</span><span className="mt-1 block text-[10px] text-slate-500">Weekly, monthly and yearly charts</span></span><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#eef2fc] text-[#111A43]"><BarChart3 size={21}/></span></button>
  </section>
  <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 attendance-enter">
   <div className="flex items-center gap-2"><MapPin className="text-[#C62839]" size={19}/><h2 className="font-extrabold text-[#111A43]">Today’s attendance</h2></div>
   {isSunday?<div className="mt-5 rounded-2xl border border-indigo-100 bg-indigo-50 p-5"><p className="font-extrabold text-[#111A43]">Enjoy your Sunday.</p><p className="mt-1 text-sm leading-6 text-slate-600">There is no attendance on Sundays. Check-in opens again on Monday.</p></div>
   :isPresent?<div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center"><div className="relative mx-auto flex h-20 w-20 items-center justify-center"><div className="attendance-pulse absolute inset-0 rounded-full border-2 border-emerald-300"/><div className="attendance-enter flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-700 text-white shadow-lg"><CheckCircle2 size={38} strokeWidth={2.5}/></div></div><h3 className="mt-3 text-xl font-black text-emerald-900">{isLate?'You’re present, but marked late.':'You’re present and punctual!'}</h3><p className="mt-2 text-sm leading-6 text-emerald-800">Your attendance has been recorded successfully. {returnMessage(data.weekday)}</p><p className="mt-3 text-xs font-semibold text-emerald-700">Checked in at {checkInTime} · {isLate?'Late':'Punctual'}</p></div>
   :recorded?<div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-5"><p className="font-bold capitalize text-amber-900">Today’s attendance: {data.todayRecord!.status}</p><p className="mt-1 text-sm leading-6 text-amber-800">Your attendance for today has already been recorded. Contact the school office if you believe it needs correction.</p></div>
   :!isCurrentDay?<div className="mt-5 rounded-2xl bg-slate-50 p-5"><p className="font-bold text-[#111A43]">Refreshing today’s attendance…</p><p className="mt-1 text-sm text-slate-500">The daily check-in refreshes automatically using Nigeria time.</p></div>
   :!data.attendanceEnabled?<div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-5"><div className="flex items-center gap-2 text-amber-900"><AlertCircle size={18}/><strong className="text-sm">Location verification is not ready yet</strong></div><p className="mt-2 text-sm leading-6 text-amber-800">Your attendance history is available. Check-in will open once the school’s exact location pin has been configured.</p></div>
   :<div className="mt-5 rounded-2xl bg-slate-50 p-5"><p className="font-bold text-[#111A43]">Ready to take attendance?</p><p className="mt-1 text-sm leading-6 text-slate-600">Be on campus and allow precise location access when prompted. Your location is checked against the school boundary.</p><button disabled={busy} onClick={markAttendance} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#C62839] px-5 py-3 text-sm font-extrabold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#a51b2b] disabled:opacity-60">{locating?<><LocateFixed className="animate-pulse" size={18}/>Verifying your location…</>:<><Footprints size={18}/>Take Attendance</>}</button><p className="mt-3 text-center text-[11px] text-slate-500">Before 8:30 a.m. = punctual · 8:30 a.m. or later = late</p></div>}
   {error&&<p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
   <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-100 px-3 py-2.5"><MapPin className="shrink-0 text-slate-400" size={15}/><p className="min-w-0 text-[11px] leading-5 text-slate-500"><strong className="text-[#111A43]">{data.locationName}</strong> · {data.locationAddress} · One check-in per day</p></div>
  </section>
 </div>;
}
