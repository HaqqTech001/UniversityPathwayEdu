import {useEffect,useMemo,useState} from 'react';
import {
  Bell, CheckCheck, Clock3, CreditCard, FileText, GraduationCap,
  Inbox, RefreshCw, Search, Sparkles, CalendarDays, CircleDot
} from 'lucide-react';
import {getStudentToken,useAuth} from '../context/AuthContext';
import {browserPushStatus,enableBrowserPush,isBrowserPushConfigured} from '../lib/onesignal';
import {upecAuthApi} from '../lib/upecAuthApi';

type Item={key:string;title:string;body:string;createdAt:string;type:string;read:boolean;targetTab?:string};
type Filter='all'|'unread'|'notice'|'application'|'examination'|'fees';

const filters:{id:Filter;label:string}[]=[
  {id:'all',label:'All activity'},
  {id:'unread',label:'Unread'},
  {id:'notice',label:'Announcements'},
  {id:'application',label:'Applications'},
  {id:'examination',label:'Exams'},
  {id:'fees',label:'Fees'}
];

function category(type:string){
  switch(type.toLowerCase()){
    case 'notice': return {label:'Announcement',icon:Bell,style:'bg-blue-50 text-blue-700 ring-blue-100'};
    case 'application': return {label:'Application',icon:FileText,style:'bg-violet-50 text-violet-700 ring-violet-100'};
    case 'examination': return {label:'Examination',icon:GraduationCap,style:'bg-amber-50 text-amber-700 ring-amber-100'};
    case 'fees': return {label:'Fees & payments',icon:CreditCard,style:'bg-emerald-50 text-emerald-700 ring-emerald-100'};
    default: return {label:type||'Update',icon:CircleDot,style:'bg-slate-100 text-slate-700 ring-slate-200'};
  }
}

function dateLabel(value:string){
  if(!value)return 'Recently';
  const date=new Date(value);
  if(Number.isNaN(date.getTime()))return 'Recently';
  const diff=Date.now()-date.getTime();
  if(diff<60_000)return 'Just now';
  if(diff<3_600_000)return new Intl.RelativeTimeFormat('en',{numeric:'auto'}).format(-Math.floor(diff/60_000),'minute');
  if(diff<86_400_000)return new Intl.RelativeTimeFormat('en',{numeric:'auto'}).format(-Math.floor(diff/3_600_000),'hour');
  if(diff<7*86_400_000)return new Intl.RelativeTimeFormat('en',{numeric:'auto'}).format(-Math.floor(diff/86_400_000),'day');
  return new Intl.DateTimeFormat('en-NG',{day:'numeric',month:'short',year:'numeric'}).format(date);
}

export default function StudentNotifications(){
  const {currentUser}=useAuth();
  const [pushEnabled,setPushEnabled]=useState(false);
  const [pushBusy,setPushBusy]=useState(false);
  const [pushMessage,setPushMessage]=useState('');
  const [items,setItems]=useState<Item[]>([]);
  const [busy,setBusy]=useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [error,setError]=useState('');
  const [filter,setFilter]=useState<Filter>('all');
  const [query,setQuery]=useState('');
  const [workingKey,setWorkingKey]=useState('');
  const [markingAll,setMarkingAll]=useState(false);

  const refresh=async(silent=false)=>{
    const token=getStudentToken();
    if(!token){setError('Please sign in to view your notifications.');setBusy(false);return;}
    if(silent)setRefreshing(true);else setBusy(true);
    setError('');
    try{
      const data=await upecAuthApi.studentNotifications(token);
      setItems(Array.isArray(data.notifications)?data.notifications:[]);window.dispatchEvent(new Event('upec:student-notifications-refresh'));
    }catch(e){setError(e instanceof Error?e.message:'Notifications are temporarily unavailable.');}
    finally{setBusy(false);setRefreshing(false);}
  };

  useEffect(()=>{
    void refresh();
    const sync=()=>{if(document.visibilityState==='visible')void refresh(true);};
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh(true);},20000);
    window.addEventListener('focus',sync);
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('upec:student-notifications-refresh-request',sync);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync);window.removeEventListener('upec:student-notifications-refresh-request',sync);};
  },[]);
  useEffect(()=>{if(!currentUser?.id||!isBrowserPushConfigured())return;let active=true;void browserPushStatus().then(status=>{if(active)setPushEnabled(status.enabled);}).catch(error=>{if(active)setPushMessage(error instanceof Error?error.message:'Browser alerts are unavailable.');});return()=>{active=false;};},[currentUser?.id]);
  const enablePush=async()=>{if(!currentUser?.id||pushBusy)return;setPushBusy(true);setPushMessage('');try{const result=await enableBrowserPush(currentUser.id);setPushEnabled(result.enabled);setPushMessage(result.enabled?'Browser alerts are enabled on this device.':'Please allow browser notifications to continue.');}catch(error){setPushMessage(error instanceof Error?error.message:'Unable to enable browser alerts.');}finally{setPushBusy(false);}};

  const unread=items.filter(item=>!item.read).length;
  const visible=useMemo(()=>{
    const needle=query.trim().toLowerCase();
    return items.filter(item=>{
      const matchesFilter=filter==='all'||(filter==='unread'?!item.read:item.type.toLowerCase()===filter);
      const matchesQuery=!needle||[item.title,item.body,item.type].join(' ').toLowerCase().includes(needle);
      return matchesFilter&&matchesQuery;
    });
  },[items,filter,query]);

  const openNotification=async(item:Item)=>{
    if(workingKey)return;
    const target=item.targetTab||(item.type==='fees'?'payments':item.type==='examination'?'cbt':item.type==='application'?'applications':item.type==='notice'?'notices':'overview');
    // Navigate to the relevant portal module first, then persist the read receipt.
    window.location.hash=target;
    const token=getStudentToken();
    if(!item.read&&token){
      setWorkingKey(item.key);
      try{
        await upecAuthApi.markNotificationRead(token,item.key);
        setItems(current=>current.map(n=>n.key===item.key?{...n,read:true}:n));
        window.dispatchEvent(new Event('upec-notifications-changed'));
      }catch{
        window.dispatchEvent(new Event('upec:student-notifications-refresh-request'));
      }finally{setWorkingKey('');}
    }
  };

  const markAll=async()=>{
    const token=getStudentToken();if(!token||!unread||markingAll)return;
    setMarkingAll(true);setError('');
    const pending=items.filter(item=>!item.read);
    const results=await Promise.allSettled(pending.map(item=>upecAuthApi.markNotificationRead(token,item.key)));
    const successful=new Set(pending.filter((_,index)=>results[index].status==='fulfilled').map(item=>item.key));
    setItems(current=>current.map(item=>successful.has(item.key)?{...item,read:true}:item));
    if(successful.size)window.dispatchEvent(new Event('upec-notifications-changed'));
    if(successful.size!==pending.length)setError('Some notifications could not be marked as read. Please try again.');
    setMarkingAll(false);
  };

  return <section className="space-y-5">
    <div className="relative isolate overflow-hidden rounded-[1.75rem] bg-[#111a43] px-6 py-7 text-white shadow-[0_18px_50px_rgba(17,26,67,0.16)] sm:px-8 sm:py-9">
      <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full border border-white/10"/>
      <div className="pointer-events-none absolute -right-2 -top-10 h-52 w-52 rounded-full border border-white/10"/>
      <div className="pointer-events-none absolute -bottom-24 right-1/4 h-52 w-52 rounded-full bg-[#c62839]/25 blur-3xl"/>
      <div className="relative flex flex-wrap items-end justify-between gap-5">
        <div className="max-w-xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold tracking-wide text-white/85">
            <Sparkles size={14}/> YOUR CAMPUS, IN THE LOOP
          </div>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Notifications</h2>
          <p className="mt-2 max-w-lg text-sm leading-6 text-white/70 sm:text-base">Important updates about your applications, learning, examinations and payments—all in one place.</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2.5 ring-1 ring-white/10">
              <Bell size={17} className="text-[#f2b9c0]"/>
              <span className="text-sm font-semibold">{items.length} updates</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2.5 ring-1 ring-white/10">
              <span className="h-2 w-2 rounded-full bg-[#ff8b98]"/>
              <span className="text-sm font-semibold">{unread} unread</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={()=>void refresh(true)} disabled={refreshing||busy} className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/15 disabled:opacity-60">
            <RefreshCw size={15} className={refreshing?'animate-spin':''}/> Refresh
          </button>
          <div className="hidden h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-white/10 sm:flex">
            <Bell size={30} strokeWidth={1.5}/>
          </div>
        </div>
      </div>
    </div>

    <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#111a43]/5 text-[#111a43]"><Bell size={19}/></div>
        <div><p className="text-sm font-bold text-[#111a43]">Browser notifications</p><p className="mt-1 text-xs leading-5 text-slate-500">{!isBrowserPushConfigured()?'Browser push is not configured by the institution yet.':pushEnabled?'This device is set to receive important updates.':'Enable alerts on this device to hear about important updates even when the portal is closed.'}</p>{pushMessage&&<p role="status" className="mt-1 text-xs text-slate-600">{pushMessage}</p>}</div>
      </div>
      {isBrowserPushConfigured()&&<button type="button" onClick={()=>void enablePush()} disabled={pushBusy||pushEnabled||!currentUser?.id} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#111a43] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#202d62] disabled:cursor-not-allowed disabled:opacity-50">{pushBusy?'Enabling…':pushEnabled?'Alerts enabled':'Enable browser alerts'}</button>}
    </div>

    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total updates</span><Inbox size={17} className="text-slate-400"/></div>
        <p className="mt-2 text-2xl font-bold tracking-tight text-[#111a43]">{items.length}</p>
        <p className="mt-1 text-xs text-slate-500">Your notification history</p>
      </div>
      <div className="rounded-2xl border border-rose-100 bg-rose-50/60 p-4 shadow-sm">
        <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-rose-700">Awaiting attention</span><Bell size={17} className="text-rose-500"/></div>
        <p className="mt-2 text-2xl font-bold tracking-tight text-[#111a43]">{unread}</p>
        <p className="mt-1 text-xs text-rose-700/80">Unread notifications</p>
      </div>
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Latest update</span><Clock3 size={17} className="text-slate-400"/></div>
        <p className="mt-2 text-lg font-bold tracking-tight text-[#111a43]">{items.length?dateLabel(items[0].createdAt):'Nothing yet'}</p>
        <p className="mt-1 text-xs text-slate-500">Most recent activity</p>
      </div>
    </div>

    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-bold text-[#111a43]">Your activity</h3><p className="mt-1 text-xs text-slate-500">Stay on top of what needs your attention.</p></div>
          <button type="button" onClick={()=>void markAll()} disabled={!unread||markingAll} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-[#c62839] transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40">
            <CheckCheck size={15}/>{markingAll?'Updating…':'Mark all as read'}
          </button>
        </div>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <label className="relative block flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
            <input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search notifications…" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#c62839]/50 focus:bg-white focus:ring-4 focus:ring-rose-100"/>
          </label>
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter notifications">
            {filters.map(option=><button key={option.id} type="button" role="tab" aria-selected={filter===option.id} onClick={()=>setFilter(option.id)} className={'rounded-lg px-3 py-2 text-xs font-semibold transition '+(filter===option.id?'bg-[#111a43] text-white shadow-sm':'bg-slate-100 text-slate-600 hover:bg-slate-200')}>{option.label}{option.id==='unread'&&unread>0?' · '+unread:''}</button>)}
          </div>
        </div>
      </div>

      {error&&<div role="alert" className="mx-4 mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 sm:mx-6">{error}</div>}

      {busy?<div className="space-y-3 p-5" aria-label="Loading notifications">{[1,2,3].map(n=><div key={n} className="animate-pulse rounded-xl border border-slate-100 p-5"><div className="h-3 w-24 rounded bg-slate-200"/><div className="mt-3 h-4 w-2/3 rounded bg-slate-200"/><div className="mt-3 h-3 w-full rounded bg-slate-100"/><div className="mt-2 h-3 w-4/5 rounded bg-slate-100"/></div>)}</div>
      :visible.length===0?<div className="px-6 py-14 text-center sm:py-16">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400"><Inbox size={25}/></div>
        <h4 className="mt-4 font-bold text-[#111a43]">{items.length?'No matching notifications':'You’re all caught up'}</h4>
        <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-slate-500">{items.length?'Try another category or change your search.':'When there’s an announcement or an update to your student account, it will appear here.'}</p>
        {(filter!=='all'||query)&&<button type="button" onClick={()=>{setFilter('all');setQuery('');}} className="mt-4 text-sm font-bold text-[#c62839] hover:underline">Clear filters</button>}
      </div>
      :<ul className="divide-y divide-slate-100">
        {visible.map(item=>{
          const meta=category(item.type);const Icon=meta.icon;
          return <li key={item.key} className={'relative transition hover:bg-slate-50/80 '+(!item.read?'bg-[#fffafb]':'')}>
            {!item.read&&<span className="absolute bottom-4 left-0 top-4 w-1 rounded-r-full bg-[#c62839]"/>}
            <button type="button" onClick={()=>void openNotification(item)} disabled={Boolean(workingKey)} aria-label={item.title+' — open related portal section and mark as read'} className="flex w-full gap-3.5 px-4 py-5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c62839] disabled:cursor-wait disabled:opacity-70 sm:gap-4 sm:px-6">
              <div className={'mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 '+meta.style}><Icon size={19}/></div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={'inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ring-1 ring-inset '+meta.style}>{meta.label}</span>
                  {!item.read&&<span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#c62839]"><span className="h-1.5 w-1.5 rounded-full bg-[#c62839]"/>New</span>}
                  {workingKey===item.key&&<span className="text-[10px] font-semibold text-slate-400">Opening…</span>}
                </div>
                <h4 className={'mt-2 text-sm leading-5 text-[#111a43] sm:text-[15px] '+(!item.read?'font-bold':'font-semibold')}>{item.title}</h4>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-slate-600">{item.body}</p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-400"><CalendarDays size={13}/>{dateLabel(item.createdAt)}</span>
                  <span className={'inline-flex items-center gap-1 text-xs font-semibold '+(!item.read?'text-[#c62839]':'text-slate-400')}>{item.read?'Read · Open section':'Open section · Mark as read'} <span aria-hidden="true">→</span></span>
                </div>
              </div>
            </button>
          </li>;
        })}
      </ul>}
      {!busy&&visible.length>0&&<div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-center text-xs text-slate-400">Showing {visible.length} of {items.length} notifications</div>}
    </div>
  </section>;
}
