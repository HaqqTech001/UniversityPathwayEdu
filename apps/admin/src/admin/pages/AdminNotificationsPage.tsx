import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { notifyPortal } from '../../components/PortalToasts';
import { Activity, Search, ChevronDown, FileText, CheckCircle2, Clock3, AlertCircle, Bell, Mail, Radio, ShieldCheck } from 'lucide-react';

type ActivityItem = { id: string; title: string; body: string; created_at: string; status?: string; reference_number?: string };
type DeliveryHealth = {configured:{email:boolean;browserPush:boolean};storageAvailable:boolean;email:{pending:number;sent:number;failed:number}|null;browserPush:{pending:number;sent:number;failed:number}|null};
type StaffNotification={id:string;category:string;title:string;body:string;action_url?:string|null;read_at:string|null;created_at:string};
type Metrics={total:number;submitted:number;underReview:number;approved:number;actionRequired:number;rejected:number;unread:number};
const emptyMetrics:Metrics={total:0,submitted:0,underReview:0,approved:0,actionRequired:0,rejected:0,unread:0};
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
async function loadNotificationMetrics():Promise<Metrics>{
 const token=sessionStorage.getItem('upec_admin_session')||localStorage.getItem('upec_admin_session');
 if(!token)throw new Error('Your Admin session has expired. Please sign in again.');
 const response=await fetch(API_BASE+'/api/staff/notifications/overview',{headers:{Authorization:'Bearer '+token}});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||'Unable to load notification metrics.');
 return data.metrics||emptyMetrics;
}
async function loadDeliveryHealth():Promise<DeliveryHealth>{
 const token=sessionStorage.getItem('upec_admin_session');
 if(!token)throw new Error('Your Admin session has expired. Please sign in again.');
 const response=await fetch(API_BASE+'/api/staff/notifications/delivery',{headers:{Authorization:'Bearer '+token}});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||'Unable to load notification delivery health.');
 return data as DeliveryHealth;
}
async function loadActivity(offset: number) {
  const token = sessionStorage.getItem('upec_admin_session');
  if (!token) throw new Error('Your Admin session has expired. Please sign in again.');
  const response = await fetch(API_BASE + '/api/staff/activity?limit=50&offset=' + offset, { headers: { Authorization: 'Bearer ' + token } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Unable to load application activity.');
  return data as { activities?: ActivityItem[]; total?: number; hasMore?: boolean };
}
function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });
}
async function loadStaffNotifications():Promise<{notifications:StaffNotification[];unreadCount:number}>{
 const token=sessionStorage.getItem('upec_admin_session')||localStorage.getItem('upec_admin_session');
 if(!token)throw new Error('Your Admin session has expired. Please sign in again.');
 const response=await fetch(API_BASE+'/api/staff/notifications?limit=100',{headers:{Authorization:'Bearer '+token}});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||'Unable to load notifications.');
 return data;
}
async function markStaffNotificationRead(id:string){
 const token=sessionStorage.getItem('upec_admin_session')||localStorage.getItem('upec_admin_session');
 if(!token)throw new Error('Your Admin session has expired. Please sign in again.');
 const response=await fetch(API_BASE+'/api/staff/notifications/read',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({id})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||'Unable to update notification.');
}
export default function AdminNotificationsPage() {
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [staffNotifications,setStaffNotifications]=useState<StaffNotification[]>([]);
  const [staffNotificationsLoading,setStaffNotificationsLoading]=useState(true);
  const [metrics,setMetrics]=useState<Metrics>(emptyMetrics);
  const loadStaffInbox=useCallback(async()=>{setStaffNotificationsLoading(true);try{const data=await loadStaffNotifications();setStaffNotifications(data.notifications||[]);}catch(e){notifyPortal('error',e instanceof Error?e.message:'Unable to load notifications.');}finally{setStaffNotificationsLoading(false);}},[]);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [error, setError] = useState('');
  const [delivery,setDelivery]=useState<DeliveryHealth|null>(null);

  const [deliveryLoading,setDeliveryLoading]=useState(true);
  const loadHealth=useCallback(async()=>{
    setDeliveryLoading(true);
    try{setDelivery(await loadDeliveryHealth());}
    catch(e){notifyPortal('error',e instanceof Error?e.message:'Delivery health unavailable.');}
    finally{setDeliveryLoading(false);}
  },[]);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await loadActivity(0);
      setItems(data.activities || []); setTotal(data.total || 0); setHasMore(Boolean(data.hasMore));
    } catch (e) { notifyPortal('error',e instanceof Error ? e.message : 'Unable to load activity.'); }
    finally { setLoading(false); }
  }, []);
  const loadMetrics=useCallback(async()=>{try{setMetrics(await loadNotificationMetrics());}catch(e){notifyPortal('error',e instanceof Error?e.message:'Unable to load notification metrics.');}},[]);
  const refreshAll=useCallback(()=>{void load();void loadStaffInbox();void loadHealth();void loadMetrics();},[load,loadStaffInbox,loadHealth,loadMetrics]);
  useEffect(() => { refreshAll(); }, [refreshAll]);
  useEffect(() => { const refresh=()=>refreshAll();window.addEventListener('upec-admin-refresh-active-module',refresh);window.addEventListener('upec-admin-notifications-changed',refresh);const timer=window.setInterval(refreshAll,30000);return()=>{window.removeEventListener('upec-admin-refresh-active-module',refresh);window.removeEventListener('upec-admin-notifications-changed',refresh);window.clearInterval(timer);};},[refreshAll]);
  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const data = await loadActivity(items.length);
      const incoming = data.activities || [];
      setItems(current => { const known = new Set(current.map(item => item.id)); return [...current, ...incoming.filter(item => !known.has(item.id))]; });
      setHasMore(Boolean(data.hasMore)); setTotal(data.total || total);
    } catch (e) { notifyPortal('error',e instanceof Error ? e.message : 'Unable to load more activity.'); }
    finally { setLoadingMore(false); }
  };
  const filtered = useMemo(() => items.filter(item => {
    const matchesStatus = status === 'all' || item.status === status;
    const matchesQuery = [item.title, item.body, item.reference_number].join(' ').toLowerCase().includes(query.trim().toLowerCase());
    return matchesStatus && matchesQuery;
  }), [items, query, status]);
  const statusIcon = (value?: string) => value === 'approved' ? <CheckCircle2 size={16}/> : value === 'rejected' || value === 'action_required' ? <AlertCircle size={16}/> : <Clock3 size={16}/>;
  return <div className="min-w-0 space-y-4 sm:space-y-5">
    <header className="relative isolate overflow-hidden rounded-2xl bg-[#111A43] px-5 py-6 text-white shadow-sm sm:px-7">
      <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full border border-white/10"/><div className="pointer-events-none absolute -bottom-24 right-1/4 h-48 w-48 rounded-full bg-[#C62839]/25 blur-3xl"/>
      <div className="relative flex flex-wrap items-end justify-between gap-4"><div><div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-bold tracking-wider text-white/80"><ShieldCheck size={13}/> COMMUNICATIONS OVERVIEW</div><h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">Notifications &amp; Delivery</h1><p className="mt-1 max-w-xl text-xs leading-5 text-white/70">Monitor application activity and check the health of email and browser push delivery separately.</p></div></div>
    </header>
<section aria-label="Notification metrics" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
      {[['Total applications',metrics.total],['Submitted',metrics.submitted],['Under review',metrics.underReview],['Approved',metrics.approved],['Action required',metrics.actionRequired],['Unread alerts',metrics.unread]].map(([label,value],index)=><article key={String(label)} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4"><p className="truncate text-[10px] font-bold text-slate-500 sm:text-xs">{label}</p><p className="mt-2 text-2xl font-black tabular-nums text-[#111A43]">{loading?'—':Number(value).toLocaleString('en-NG')}</p></article>)}
    </section>
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5"><div><h2 className="text-sm font-extrabold text-[#111A43]">Your notifications</h2><p className="mt-1 text-xs text-slate-500">New applications, exam activity and important system updates for your staff account.</p></div><span className="rounded-full bg-[#111A43]/5 px-3 py-1 text-[10px] font-bold text-[#111A43]">{metrics.unread.toLocaleString('en-NG')} unread</span></div>
      
      {staffNotificationsLoading?<div className="p-8 text-center text-xs text-slate-500">Loading notifications…</div>:staffNotifications.length===0?<div className="p-10 text-center"><Bell size={26} className="mx-auto text-slate-300"/><p className="mt-2 text-sm font-bold text-[#111A43]">You're all caught up</p><p className="mt-1 text-xs text-slate-500">New application submissions and examination updates will appear here.</p></div>:<div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto">{staffNotifications.map(n=><article key={n.id} className={'flex gap-3 px-4 py-4 sm:px-5 '+(!n.read_at?'bg-[#F7F8FC]':'bg-white')}><span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#111A43]/5 text-[#111A43]"><Bell size={16}/></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-bold text-[#111A43]">{n.title}</h3><time className="text-[10px] text-slate-400">{formatDate(n.created_at)}</time></div><p className="mt-1 text-xs leading-5 text-slate-600">{n.body}</p><div className="mt-2 flex items-center gap-3">{!n.read_at&&<button type="button" onClick={async()=>{try{await markStaffNotificationRead(n.id);setStaffNotifications(current=>current.map(x=>x.id===n.id?{...x,read_at:new Date().toISOString()}:x));window.dispatchEvent(new Event('upec-admin-notifications-changed'));}catch(e){notifyPortal('error',e instanceof Error?e.message:'Unable to mark notification as read.');}}} className="text-[10px] font-bold text-[#C62839] hover:underline">Mark as read</button>}{n.action_url&&<button type="button" onClick={()=>{window.dispatchEvent(new CustomEvent('upec-admin-open-notification',{detail:{actionUrl:n.action_url,category:n.category,title:n.title,body:n.body}}));}} className="text-[10px] font-bold text-[#111A43] hover:underline">Open affected record</button>}</div></div></article>)}</div>}
    </section>
    <section className="grid gap-3 sm:grid-cols-2">
      <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between"><div className="flex items-center gap-2 text-sm font-bold text-[#111A43]"><Mail size={17}/>Email delivery</div><span className={'rounded-full px-2.5 py-1 text-[10px] font-bold '+(delivery?.configured.email?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700')}>{deliveryLoading?'Checking…':delivery?.configured.email?'Configured':'Not configured'}</span></div><div className="mt-4 grid grid-cols-3 gap-2">{[['Pending',delivery?.email?.pending],['Sent',delivery?.email?.sent],['Failed',delivery?.email?.failed]].map(([label,value])=><div key={String(label)} className="rounded-xl bg-slate-50 p-3"><p className="text-xl font-extrabold tabular-nums text-[#111A43]">{deliveryLoading?'—':value??'—'}</p><p className="mt-1 text-[10px] font-semibold text-slate-500">{label}</p></div>)}</div></article>
      <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between"><div className="flex items-center gap-2 text-sm font-bold text-[#111A43]"><Radio size={17}/>Browser push</div><span className={'rounded-full px-2.5 py-1 text-[10px] font-bold '+(delivery?.configured.browserPush?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700')}>{deliveryLoading?'Checking…':delivery?.configured.browserPush?'Configured':'Not configured'}</span></div><div className="mt-4 grid grid-cols-3 gap-2">{[['Pending',delivery?.browserPush?.pending],['Sent',delivery?.browserPush?.sent],['Failed',delivery?.browserPush?.failed]].map(([label,value])=><div key={String(label)} className="rounded-xl bg-slate-50 p-3"><p className="text-xl font-extrabold tabular-nums text-[#111A43]">{deliveryLoading?'—':value??'—'}</p><p className="mt-1 text-[10px] font-semibold text-slate-500">{label}</p></div>)}</div></article>
    </section>
    
    
    <p className="text-[11px] text-slate-500">Delivery counts are queue records, not proof that a recipient opened an email or saw a browser alert. Browser push requires OneSignal configuration and recipient opt-in.</p>
    
    <section className="flex min-h-[320px] max-h-[min(68dvh,760px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="shrink-0 flex flex-col gap-2 border-b border-slate-100 p-3 sm:flex-row">
        <div className="relative min-w-0 flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search applications, students or references" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-[#111A43]"/></div>
        <div className="relative"><select value={status} onChange={e => setStatus(e.target.value)} className="w-full appearance-none rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-8 text-xs sm:w-48"><option value="all">All statuses</option><option value="submitted">Submitted</option><option value="under_review">Under review</option><option value="approved">Approved</option><option value="action_required">Action required</option><option value="rejected">Rejected</option></select><ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"/></div>
      </div>
      {error && <p role="alert" className="shrink-0 m-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
      {loading ? <p className="min-h-0 flex-1 overflow-auto p-8 text-center text-xs text-slate-500">Loading live activity…</p> : filtered.length === 0 ? <div className="min-h-0 flex-1 overflow-auto p-10 text-center"><Activity size={28} className="mx-auto text-slate-300"/><p className="mt-2 text-sm font-bold text-[#111A43]">No activity found</p><p className="mt-1 text-xs text-slate-500">New application submissions and review updates will appear here.</p></div> :
        <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto overscroll-contain">{filtered.map(item => <article key={item.id} className="flex gap-3 p-4">
          <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : item.status === 'rejected' || item.status === 'action_required' ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-[#111A43]'}`}>{statusIcon(item.status)}</span>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xs font-bold text-[#111A43]">{item.title}</h2><time className="text-[10px] text-slate-400">{formatDate(item.created_at)}</time></div><p className="mt-1 break-words text-xs text-slate-600">{item.body}</p>{item.reference_number && <p className="mt-1 font-mono text-[10px] text-slate-400">{item.reference_number}</p>}</div>
        </article>)}</div>}
      {hasMore && <div className="shrink-0 border-t border-slate-100 p-3 text-center"><button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-[#111A43] disabled:opacity-50">{loadingMore ? 'Loading…' : 'Load more activity'}</button></div>}
    </section>
  </div>;
}
